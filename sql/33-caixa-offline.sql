-- =========================================================
--  VYNTRA — parte 33 · CAIXA OFFLINE
--  Quando a internet da loja cai, o caixa continua funcionando no computador
--  (vendas, sangria, abrir e fechar turno). Quando a internet volta, o painel
--  manda tudo pra cá sozinho, pela função offline_sync.
--  Cada coisa feita offline tem um código único (client_uuid): se for enviada
--  duas vezes, entra uma vez só.
--  Só ACRESCENTA colunas e uma função nova: não muda nada do que já funciona.
--  (pode rodar mais de uma vez sem problema)
-- =========================================================

alter table orders         add column if not exists client_uuid uuid;
alter table cash_sessions  add column if not exists client_uuid uuid;
alter table cash_movements add column if not exists client_uuid uuid;

create unique index if not exists orders_client_uuid         on orders         (store_id, client_uuid) where client_uuid is not null;
create unique index if not exists cash_sessions_client_uuid  on cash_sessions  (store_id, client_uuid) where client_uuid is not null;
create unique index if not exists cash_movements_client_uuid on cash_movements (store_id, client_uuid) where client_uuid is not null;

-- p.kind:
--   'session' → turno aberto offline (pode já vir com o fechamento junto)
--   'close'   → fechamento de um turno (aberto online ou offline)
--   'move'    → sangria / suprimento / entrada / saída
--   'sale'    → venda no balcão
create or replace function offline_sync(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_store bigint; v_kind text := p->>'kind'; v_uuid uuid := nullif(p->>'uuid','')::uuid;
  v_id bigint; v_sess bigint; v_owner uuid; o orders; it jsonb; prod products; sprod products;
  v_qty int; v_units numeric; v_unit numeric; v_line numeric; v_sub numeric := 0; v_cust bigint; v_fiado numeric;
begin
  -- quem envia precisa ser da equipe (ativo) de uma loja liberada. Não exige estar no horário:
  -- a venda já aconteceu lá na loja, só está chegando agora.
  select store_id into v_store from staff where user_id = v_uid and active;
  if v_store is null then raise exception 'Sem permissão para enviar as vendas offline'; end if;
  if not store_ok(v_store) then raise exception 'Esta loja está indisponível no momento'; end if;
  perform set_config('app.store', v_store::text, true);

  -- ---------- turno aberto offline ----------
  if v_kind = 'session' then
    select id into v_id from cash_sessions where store_id = v_store and client_uuid = v_uuid;
    if v_id is null then
      -- dono do turno: quem abriu (se for da mesma loja); senão quem está enviando
      v_owner := nullif(p->>'user_id','')::uuid;
      if v_owner is null or not exists (select 1 from staff where user_id = v_owner and store_id = v_store) then v_owner := v_uid; end if;
      begin
        insert into cash_sessions (store_id, user_id, opened_at, opening_amount, operator, opened_by,
                                   closed_at, closing_amount, expected_amount, closed_by, notes, client_uuid)
        values (v_store, v_owner, coalesce(nullif(p->>'opened_at','')::timestamptz, now()), coalesce(nullif(p->>'opening_amount','')::numeric, 0),
                p->>'operator', p->>'opened_by',
                nullif(p->>'closed_at','')::timestamptz, nullif(p->>'closing_amount','')::numeric, nullif(p->>'expected_amount','')::numeric,
                p->>'closed_by', nullif(p->>'notes',''), v_uuid)
        returning id into v_id;
      exception when unique_violation then
        return jsonb_build_object('ok', false, 'reason', 'outro_caixa_aberto');
      end;
    elsif nullif(p->>'closed_at','') is not null then
      update cash_sessions set closed_at = (p->>'closed_at')::timestamptz, closing_amount = nullif(p->>'closing_amount','')::numeric,
             expected_amount = nullif(p->>'expected_amount','')::numeric, closed_by = p->>'closed_by', notes = nullif(p->>'notes','')
       where id = v_id and closed_at is null;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  -- de qual turno é: id do servidor (turno aberto online) ou código do turno aberto offline
  v_sess := nullif(p->>'session_id','')::bigint;
  if v_sess is not null and not exists (select 1 from cash_sessions where id = v_sess and store_id = v_store) then v_sess := null; end if;
  if v_sess is null and nullif(p->>'session_uuid','') is not null then
    select id into v_sess from cash_sessions where store_id = v_store and client_uuid = (p->>'session_uuid')::uuid;
    if v_sess is null then raise exception 'O turno desta venda ainda não foi enviado'; end if;
  end if;

  -- ---------- fechamento ----------
  if v_kind = 'close' then
    if v_sess is null then raise exception 'Turno não encontrado'; end if;
    update cash_sessions set closed_at = coalesce(nullif(p->>'closed_at','')::timestamptz, now()), closing_amount = nullif(p->>'closing_amount','')::numeric,
           expected_amount = nullif(p->>'expected_amount','')::numeric, closed_by = p->>'closed_by', notes = nullif(p->>'notes','')
     where id = v_sess and closed_at is null;
    return jsonb_build_object('ok', true, 'id', v_sess);
  end if;

  -- ---------- sangria / suprimento ----------
  if v_kind = 'move' then
    select id into v_id from cash_movements where store_id = v_store and client_uuid = v_uuid;
    if v_id is null then
      insert into cash_movements (store_id, session_id, kind, amount, payment_method, description, created_at, client_uuid)
      values (v_store, v_sess, p->>'move_kind', (p->>'amount')::numeric, nullif(p->>'payment_method',''), nullif(p->>'description',''),
              coalesce(nullif(p->>'created_at','')::timestamptz, now()), v_uuid)
      returning id into v_id;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  -- ---------- venda no balcão ----------
  if v_kind = 'sale' then
    select * into o from orders where store_id = v_store and client_uuid = v_uuid;
    if o.id is not null then return jsonb_build_object('ok', true, 'id', o.id, 'number', o.number, 'dup', true); end if;

    -- cliente: pelo telefone (cria ou acha) ou pelo id já conhecido
    if length(regexp_replace(coalesce(p->>'customer_phone',''), '\D', '', 'g')) >= 8 then
      insert into customers (store_id, name, phone) values (v_store, coalesce(nullif(p->>'customer_name',''), 'Cliente'), p->>'customer_phone')
      on conflict (store_id, phone) do update set name = coalesce(nullif(excluded.name, 'Cliente'), customers.name)
      returning id into v_cust;
    elsif nullif(p->>'customer_id','') is not null then
      select id into v_cust from customers where id = (p->>'customer_id')::bigint and store_id = v_store;
    end if;

    insert into orders (store_id, customer_name, customer_phone, customer_id, type, payment_method, change_for, notes,
                        status, cash_session_id, created_at, client_uuid)
    values (v_store, coalesce(nullif(p->>'customer_name',''), 'Venda balcão'), nullif(p->>'customer_phone',''), v_cust, 'balcao',
            p->>'payment_method', nullif(p->>'change_for','')::numeric, p->>'notes',
            'novo', v_sess, coalesce(nullif(p->>'created_at','')::timestamptz, now()), v_uuid)
    returning * into o;

    -- itens com o preço que foi cobrado na hora (offline), e baixa no estoque igual à venda normal
    for it in select * from jsonb_array_elements(coalesce(p->'items','[]')) loop
      v_qty := greatest(1, coalesce((it->>'qty')::int, 1));
      v_unit := coalesce((it->>'unit_price')::numeric, 0);
      v_line := round(v_unit * v_qty, 2);
      v_sub := v_sub + v_line;
      prod := null;
      select * into prod from products where id = nullif(it->>'product_id','')::bigint and store_id = v_store;
      insert into order_items (store_id, order_id, product_id, name, unit_price, qty, options, total)
      values (v_store, o.id, prod.id, coalesce(prod.name, it->>'name', 'Produto'), v_unit, v_qty, '[]', v_line);
      if prod.id is not null then
        sprod := null;
        select * into sprod from products where id = coalesce(prod.stock_parent_id, prod.id);
        v_units := v_qty * case when prod.stock_parent_id is not null then coalesce(prod.stock_factor, 1) else 1 end;
        if sprod.track_stock then
          update products set stock_qty = stock_qty - v_units where id = sprod.id;
          insert into stock_movements (store_id, product_id, kind, qty, description, order_id)
          values (v_store, sprod.id, 'venda', -v_units, 'Pedido #' || o.number || ' (offline)' ||
                  case when sprod.id <> prod.id then ' · ' || v_qty || 'x ' || prod.name else '' end, o.id);
        end if;
      end if;
    end loop;

    update orders set subtotal = v_sub, delivery_fee = 0,
           discount = least(v_sub, greatest(0, coalesce(nullif(p->>'discount','')::numeric, 0))),
           total = v_sub - least(v_sub, greatest(0, coalesce(nullif(p->>'discount','')::numeric, 0))),
           payments = case when jsonb_typeof(p->'payments') = 'array' and jsonb_array_length(p->'payments') > 0 then p->'payments' else null end
     where id = o.id;
    -- concluído num segundo passo, igual ao caixa normal (assim a fidelidade conta os pontos)
    update orders set status = 'concluido' where id = o.id returning * into o;

    -- fiado: lança a compra na conta do cliente
    v_fiado := coalesce(nullif(p->>'fiado','')::numeric, 0);
    if v_fiado > 0 and v_cust is not null then
      insert into credit_entries (store_id, customer_id, kind, amount, description, order_id, created_at)
      values (v_store, v_cust, 'compra', v_fiado, 'Balcão #' || o.number || ' (offline)', o.id, o.created_at);
    end if;

    return jsonb_build_object('ok', true, 'id', o.id, 'number', o.number, 'total', o.total);
  end if;

  raise exception 'Tipo desconhecido: %', v_kind;
end $$;

revoke all on function offline_sync(jsonb) from public, anon;
grant execute on function offline_sync(jsonb) to authenticated;

notify pgrst, 'reload schema';
