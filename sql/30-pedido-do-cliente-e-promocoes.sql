-- =========================================================
--  VYNTRA — parte 30 · Nº DO PEDIDO DO CLIENTE + PROMOÇÕES
--  1) Cada pedido guarda se é o 1º, 2º, 3º… pedido daquele cliente
--     (aparece no painel e na nota impressa).
--  2) Cliente pode ficar marcado como "não quer promoção".
--  (pode rodar mais de uma vez sem problema)
-- =========================================================

alter table orders add column if not exists customer_seq integer;
alter table customers add column if not exists no_promo boolean not null default false;

-- conta os pedidos anteriores do mesmo cliente (sem contar cancelados)
create or replace function orders_customer_seq() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.customer_id is null then
    new.customer_seq := null;
  elsif tg_op = 'INSERT' or old.customer_id is distinct from new.customer_id then
    select count(*) + 1 into new.customer_seq
      from orders o
     where o.customer_id = new.customer_id
       and o.id <> new.id
       and o.status <> 'cancelado'
       and o.created_at < coalesce(new.created_at, now());
  end if;
  return new;
end $$;

drop trigger if exists orders_customer_seq on orders;
create trigger orders_customer_seq before insert or update of customer_id on orders
  for each row execute function orders_customer_seq();

-- preenche os pedidos que já existem
update orders o set customer_seq = x.n
  from (select id, row_number() over (partition by customer_id order by created_at, id) n
          from orders where customer_id is not null and status <> 'cancelado') x
 where o.id = x.id and o.customer_seq is distinct from x.n;

notify pgrst, 'reload schema';
