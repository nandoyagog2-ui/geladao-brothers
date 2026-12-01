-- =========================================================
--  VYNTRA — parte 32 · ENTREGADOR COM ETAPAS (app de verdade)
--  1) 🏪 CHEGUEI NA LOJA  → a loja vê que ele está disponível
--  2) 🛵 SAÍDA            → o pedido vira "Saiu para entrega" (e o cliente é avisado)
--  3) 📍 CHEGUEI          → chegou no cliente (cliente vê "o entregador chegou")
--  4) ✔ CONCLUIR ENTREGA  → pedido concluído
--  (pode rodar mais de uma vez sem problema)
-- =========================================================

alter table couriers add column if not exists at_store_at timestamptz;   -- marcou "cheguei na loja"
alter table orders   add column if not exists assigned_at timestamptz;   -- loja passou o pedido pra ele
alter table orders   add column if not exists arrived_at  timestamptz;   -- marcou "cheguei" no cliente

-- o celular do entregador: quem ele é + entregas (pra retirar na loja e em rota)
create or replace function courier_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c couriers; s store_settings;
begin
  select * into c from couriers where token = p_token and length(coalesce(p_token,'')) >= 16;
  if c.id is null or not c.active then return jsonb_build_object('ok', false, 'erro', 'link_invalido'); end if;
  if not store_ok(c.store_id) then return jsonb_build_object('ok', false, 'erro', 'loja_bloqueada'); end if;
  select * into s from store_settings where id = c.store_id;
  return jsonb_build_object('ok', true, 'name', c.name, 'store', s.name, 'store_phone', s.whatsapp,
    'store_lat', s.store_lat, 'store_lng', s.store_lng,
    'at_store_at', case when c.at_store_at > now() - interval '12 hours' then c.at_store_at end,
    'done_today', (select count(*) from orders o where o.courier_id = c.id and o.status = 'concluido'
                     and o.created_at >= date_trunc('day', now() at time zone coalesce(s.timezone,'America/Fortaleza')) at time zone coalesce(s.timezone,'America/Fortaleza')),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'number', o.number, 'status', o.status, 'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
        'street', coalesce(o.street, o.address), 'street_number', o.street_number, 'neighborhood', o.neighborhood,
        'complement', o.complement, 'reference', o.reference, 'lat', o.lat, 'lng', o.lng,
        'total', o.total, 'payment_method', o.payment_method, 'change_for', o.change_for, 'notes', o.notes,
        'assigned_at', o.assigned_at, 'dispatched_at', o.dispatched_at, 'arrived_at', o.arrived_at,
        'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'options', i.options) order by i.id)
                           from order_items i where i.order_id = o.id), '[]'::jsonb))
        order by (o.status = 'saiu_entrega') desc, o.dispatched_at nulls last, o.assigned_at nulls last, o.id)
      from orders o where o.courier_id = c.id and o.type = 'delivery'
        and o.status in ('novo','em_preparo','pronto','saiu_entrega')
        and o.created_at > now() - interval '2 days'), '[]'::jsonb));
end $$;
grant execute on function courier_me(text) to anon, authenticated;

-- 1) cheguei na loja (p_on = false desmarca)
create or replace function courier_at_store(p_token text, p_on boolean default true) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update couriers set at_store_at = case when p_on then now() end
   where token = p_token and length(coalesce(p_token,'')) >= 16 and active;
  return found;
end $$;
grant execute on function courier_at_store(text, boolean) to anon, authenticated;

-- 2) saída: p_order = null sai com todos os pedidos que estão com ele na loja
create or replace function courier_depart(p_token text, p_order bigint default null) returns int
language plpgsql security definer set search_path = public as $$
declare c couriers; n int;
begin
  select * into c from couriers where token = p_token and length(coalesce(p_token,'')) >= 16 and active;
  if c.id is null then return 0; end if;
  update orders set status = 'saiu_entrega', dispatched_at = now(), arrived_at = null
   where courier_id = c.id and type = 'delivery' and status in ('novo','em_preparo','pronto')
     and created_at > now() - interval '2 days' and (p_order is null or id = p_order);
  get diagnostics n = row_count;
  if n > 0 then update couriers set at_store_at = null where id = c.id; end if;
  return n;
end $$;
grant execute on function courier_depart(text, bigint) to anon, authenticated;

-- 3) cheguei no cliente (avisa o cliente no WhatsApp se a extensão da loja estiver ligada agora)
create or replace function courier_arrived(p_token text, p_order bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare c couriers; o orders; s store_settings;
begin
  select * into c from couriers where token = p_token and length(coalesce(p_token,'')) >= 16 and active;
  if c.id is null then return false; end if;
  update orders set arrived_at = now()
   where id = p_order and courier_id = c.id and status = 'saiu_entrega' and arrived_at is null
  returning * into o;
  if o.id is null then
    return exists (select 1 from orders where id = p_order and courier_id = c.id and status = 'saiu_entrega');
  end if;
  select * into s from store_settings where id = c.store_id;
  if length(regexp_replace(coalesce(o.customer_phone,''), '\D', '', 'g')) >= 10
     and s.wa_seen_at > now() - interval '2 minutes'
     and coalesce((s.wa_auto->>'enabled')::boolean, true) then
    insert into wa_outbox (store_id, phone, text, kind, order_id, created_by)
    values (c.store_id, regexp_replace(o.customer_phone, '\D', '', 'g'),
      '🏍️ ' || coalesce(nullif(split_part(o.customer_name, ' ', 1), ''), 'Olá') || ', o entregador *' || split_part(c.name, ' ', 1)
        || '* chegou com seu pedido *#' || o.number || '*! Pode vir receber. 🍻', 'chegou', o.id, null);
  end if;
  return true;
end $$;
grant execute on function courier_arrived(text, bigint) to anon, authenticated;

-- 4) concluir entrega
create or replace function courier_done(p_token text, p_order bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare c couriers;
begin
  select * into c from couriers where token = p_token and length(coalesce(p_token,'')) >= 16 and active;
  if c.id is null then return false; end if;
  update orders set status = 'concluido', delivered_at = now(), arrived_at = coalesce(arrived_at, now())
   where id = p_order and courier_id = c.id and status = 'saiu_entrega';
  return found;
end $$;
grant execute on function courier_done(text, bigint) to anon, authenticated;

-- o cliente acompanha o pedido: agora também sabe quando o entregador chegou
create or replace function get_order(p_id bigint, p_phone text) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'type', o.type,
    'created_at', o.created_at, 'subtotal', o.subtotal, 'delivery_fee', o.delivery_fee,
    'discount', o.discount, 'total', o.total, 'payment_method', o.payment_method,
    'change_for', o.change_for, 'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
    'street', o.street, 'street_number', o.street_number, 'neighborhood', o.neighborhood,
    'complement', o.complement, 'reference', o.reference, 'lat', o.lat, 'lng', o.lng,
    'dispatched_at', o.dispatched_at, 'delivered_at', o.delivered_at, 'arrived_at', o.arrived_at,
    'courier', (select jsonb_build_object('name', split_part(c.name, ' ', 1), 'lat', c.last_lat, 'lng', c.last_lng, 'seen', c.last_seen)
                from couriers c where c.id = o.courier_id and o.status = 'saiu_entrega'
                  and c.last_seen > now() - interval '15 minutes'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty,
              'total', i.total, 'options', i.options, 'notes', i.notes) order by i.id)
              from order_items i where i.order_id = o.id), '[]'::jsonb))
  from orders o
  where o.id = p_id
    and regexp_replace(coalesce(o.customer_phone,''), '\D', '', 'g')
      = regexp_replace(coalesce(p_phone,''), '\D', '', 'g');
$$;
grant execute on function get_order(bigint, text) to anon, authenticated;

notify pgrst, 'reload schema';
