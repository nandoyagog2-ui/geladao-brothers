-- =========================================================
--  VYNTRA — parte 31 · TIRAR E INCLUIR ITEM NO PEDIDO (sem cancelar tudo)
--  Ex.: cliente pediu Coca 2 L que acabou → tira só ela (ou diminui a quantidade).
--  - devolve o estoque do item
--  - recalcula subtotal e total
--  - anota no pedido o que foi tirado (sai na nota e o entregador vê)
--  Só em pedido que ainda não foi concluído nem cancelado.
--  (pode rodar mais de uma vez sem problema)
-- =========================================================

create or replace function remove_order_items(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  o orders; it jsonb; oi order_items; prod products; sprod products;
  v_qty numeric; v_units numeric; v_removed numeric := 0; v_txt text := ''; v_sub numeric; v_disc numeric; v_left int;
begin
  if not staff_can('pedidos') then raise exception 'Você não tem permissão pra mexer nos pedidos'; end if;
  select * into o from orders where id = (p->>'order_id')::bigint and store_id = my_store() for update;
  if o.id is null then raise exception 'Pedido não encontrado'; end if;
  if o.status in ('cancelado', 'concluido') then raise exception 'Esse pedido já foi %: não dá pra mexer nos itens', o.status; end if;

  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    v_qty := coalesce((it->>'qty')::numeric, 0);
    if v_qty <= 0 then continue; end if;
    select * into oi from order_items where id = (it->>'order_item_id')::bigint and order_id = o.id for update;
    if oi.id is null then raise exception 'Item não é desse pedido'; end if;
    if v_qty > oi.qty then v_qty := oi.qty; end if;

    -- devolve o estoque (mesma regra da venda: fardo usa o estoque da unidade)
    if oi.product_id is not null then
      select * into prod from products where id = oi.product_id and store_id = o.store_id;
      if prod.id is not null then
        select * into sprod from products where id = coalesce(prod.stock_parent_id, prod.id);
        v_units := v_qty * case when prod.stock_parent_id is not null then coalesce(prod.stock_factor, 1) else 1 end;
        if sprod.track_stock then
          update products set stock_qty = stock_qty + v_units where id = sprod.id;
          -- tipo 'venda' positivo: se o pedido for cancelado depois, não devolve em dobro
          insert into stock_movements (store_id, product_id, kind, qty, description, order_id)
          values (o.store_id, sprod.id, 'venda', v_units, 'Tirado do pedido #' || o.number ||
                  case when sprod.id <> prod.id then ' · ' || v_qty || 'x ' || prod.name else '' end, o.id);
        end if;
      end if;
    end if;

    if v_qty >= oi.qty then
      delete from order_items where id = oi.id;
    else
      update order_items set qty = qty - v_qty, total = round(unit_price * (qty - v_qty), 2) where id = oi.id;
    end if;
    v_removed := v_removed + v_qty;
    v_txt := v_txt || case when v_txt = '' then '' else ', ' end || trim(to_char(v_qty, 'FM999990.##')) || 'x ' || oi.name;
  end loop;

  if v_removed = 0 then raise exception 'Escolha pelo menos um item pra tirar'; end if;
  select count(*) into v_left from order_items where order_id = o.id;
  if v_left = 0 then raise exception 'Não dá pra tirar todos os itens: nesse caso cancele o pedido'; end if;

  select coalesce(sum(total), 0) into v_sub from order_items where order_id = o.id;
  v_disc := least(coalesce(o.discount, 0), v_sub + coalesce(o.delivery_fee, 0));
  update orders set subtotal = v_sub, discount = v_disc,
         total = v_sub + coalesce(delivery_fee, 0) + coalesce(service_fee, 0) - v_disc,
         notes = concat_ws(E'\n', nullif(notes, ''), '❌ Tirado do pedido: ' || v_txt ||
                 coalesce(' (' || nullif(trim(p->>'reason'), '') || ')', ''))
   where id = o.id
  returning * into o;
  return jsonb_build_object('total', o.total, 'subtotal', o.subtotal, 'removed', v_txt, 'number', o.number);
end $$;

revoke all on function remove_order_items(jsonb) from public, anon;
grant execute on function remove_order_items(jsonb) to authenticated;

-- incluir item num pedido que já chegou (ex.: cliente lembrou no WhatsApp de mais uma coisa)
create or replace function add_order_items(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  o orders; it jsonb; prod products; sprod products;
  v_qty int; v_units numeric; v_unit numeric; v_tier numeric; v_txt text := ''; v_sub numeric;
begin
  if not staff_can('pedidos') then raise exception 'Você não tem permissão pra mexer nos pedidos'; end if;
  select * into o from orders where id = (p->>'order_id')::bigint and store_id = my_store() for update;
  if o.id is null then raise exception 'Pedido não encontrado'; end if;
  if o.status in ('cancelado', 'concluido') then raise exception 'Esse pedido já foi %: não dá pra mexer nos itens', o.status; end if;

  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    v_qty := coalesce((it->>'qty')::int, 0);
    if v_qty <= 0 then continue; end if;
    select * into prod from products where id = (it->>'product_id')::bigint and store_id = o.store_id;
    if prod.id is null then raise exception 'Produto não encontrado'; end if;
    -- mesmo preço do cardápio: promoção e preço por quantidade (balcão sem promoção)
    v_unit := case when o.type = 'balcao' then prod.price else coalesce(prod.promo_price, prod.price) end;
    select min((t->>'price')::numeric) into v_tier from jsonb_array_elements(coalesce(prod.price_tiers, '[]'::jsonb)) t
     where (t->>'min_qty')::int <= v_qty and (t->>'price')::numeric > 0;
    if o.type <> 'balcao' and v_tier is not null and v_tier < v_unit then v_unit := v_tier; end if;

    insert into order_items (order_id, product_id, name, unit_price, qty, options, notes, total)
    values (o.id, prod.id, prod.name, v_unit, v_qty, '[]', nullif(it->>'notes', ''), v_unit * v_qty);

    select * into sprod from products where id = coalesce(prod.stock_parent_id, prod.id);
    v_units := v_qty * case when prod.stock_parent_id is not null then coalesce(prod.stock_factor, 1) else 1 end;
    if sprod.track_stock then
      update products set stock_qty = stock_qty - v_units where id = sprod.id;
      insert into stock_movements (store_id, product_id, kind, qty, description, order_id)
      values (o.store_id, sprod.id, 'venda', -v_units, 'Incluído no pedido #' || o.number ||
              case when sprod.id <> prod.id then ' · ' || v_qty || 'x ' || prod.name else '' end, o.id);
    end if;
    v_txt := v_txt || case when v_txt = '' then '' else ', ' end || v_qty || 'x ' || prod.name;
  end loop;

  if v_txt = '' then raise exception 'Escolha pelo menos um produto'; end if;
  select coalesce(sum(total), 0) into v_sub from order_items where order_id = o.id;
  update orders set subtotal = v_sub,
         total = v_sub + coalesce(delivery_fee, 0) + coalesce(service_fee, 0) - coalesce(discount, 0),
         notes = concat_ws(E'\n', nullif(notes, ''), '➕ Incluído depois: ' || v_txt)
   where id = o.id
  returning * into o;
  return jsonb_build_object('total', o.total, 'subtotal', o.subtotal, 'added', v_txt, 'number', o.number);
end $$;

revoke all on function add_order_items(jsonb) from public, anon;
grant execute on function add_order_items(jsonb) to authenticated;

notify pgrst, 'reload schema';
