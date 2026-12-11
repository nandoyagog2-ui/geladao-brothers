-- =========================================================
--  VYNTRA — parte 33 · "PEÇA DE NOVO" (últimos pedidos do cliente)
--  O cardápio mostra os últimos pedidos do cliente NESSA loja, pelo telefone,
--  em qualquer celular, com botão "Adicionar ao carrinho".
--  Só devolve data, total e itens (nada de nome, endereço ou pagamento).
--  (pode rodar mais de uma vez sem problema)
-- =========================================================

-- busca rápida por telefone (só os números), loja por loja
create index if not exists orders_store_phone_digits
  on orders (store_id, (regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g')));

create or replace function customer_reorders(p_phone text, p_loja text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v bigint := case when nullif(trim(coalesce(p_loja, '')), '') is null then 1 else resolve_store(p_loja) end;
begin
  if d like '55%' and length(d) > 11 then d := substr(d, 3); end if;
  if length(d) not in (10, 11) or v is null or not store_ok(v) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'created_at') desc)
    from (
      select jsonb_build_object(
        'id', o.id, 'number', o.number, 'created_at', o.created_at, 'total', o.total,
        'items', coalesce((select jsonb_agg(jsonb_build_object(
                    'product_id', i.product_id, 'name', i.name, 'qty', i.qty,
                    'options', coalesce(i.options, '[]'::jsonb), 'notes', i.notes) order by i.id)
                  from order_items i where i.order_id = o.id), '[]'::jsonb)) x
      from orders o
      where o.store_id = v
        and regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g') in (d, '55' || d)
        and o.status <> 'cancelado'
        and o.tab_id is null              -- pedido de mesa não entra
      order by o.created_at desc
      limit 6
    ) t
  ), '[]'::jsonb);
end $$;
grant execute on function customer_reorders(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
