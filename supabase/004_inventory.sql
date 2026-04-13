create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  platform_id uuid not null references public.platforms(id) on delete cascade,
  sku text,
  name text not null,
  description text,
  unit text not null default 'unidad',
  current_stock numeric(14,3) not null default 0 check (current_stock >= 0),
  minimum_stock numeric(14,3) not null default 0 check (minimum_stock >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists inventory_items_platform_sku_uidx
  on public.inventory_items (platform_id, lower(sku))
  where sku is not null and btrim(sku) <> '';

create index if not exists inventory_items_platform_idx
  on public.inventory_items (platform_id, is_active, name);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  platform_id uuid not null references public.platforms(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  movement_type text not null check (movement_type in ('entry', 'exit', 'adjustment')),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  previous_stock numeric(14,3) not null,
  new_stock numeric(14,3) not null check (new_stock >= 0),
  note text,
  reference text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists inventory_movements_platform_idx
  on public.inventory_movements (platform_id, created_at desc);

create index if not exists inventory_movements_item_idx
  on public.inventory_movements (item_id, created_at desc);

drop trigger if exists set_inventory_items_updated_at on public.inventory_items;
create trigger set_inventory_items_updated_at
before update on public.inventory_items
for each row
execute procedure public.set_current_timestamp_updated_at();

create or replace function public.record_inventory_movement(
  p_platform_id uuid,
  p_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_note text default null,
  p_reference text default null,
  p_created_by uuid default null
)
returns table (
  movement_id uuid,
  item_id uuid,
  previous_stock numeric,
  new_stock numeric
)
language plpgsql
as $$
declare
  current_item public.inventory_items%rowtype;
  delta numeric;
  inserted_movement_id uuid;
begin
  if p_movement_type not in ('entry', 'exit', 'adjustment') then
    raise exception 'Tipo de movimiento inválido.';
  end if;

  if p_quantity is null or p_quantity = 0 then
    raise exception 'La cantidad debe ser distinta de cero.';
  end if;

  select *
  into current_item
  from public.inventory_items
  where id = p_item_id and platform_id = p_platform_id
  for update;

  if not found then
    raise exception 'Producto no encontrado para la plataforma activa.';
  end if;

  if p_movement_type in ('entry', 'exit') and p_quantity < 0 then
    raise exception 'Entradas y salidas deben usar cantidades positivas.';
  end if;

  delta := case
    when p_movement_type = 'entry' then p_quantity
    when p_movement_type = 'exit' then -p_quantity
    else p_quantity
  end;

  if current_item.current_stock + delta < 0 then
    raise exception 'El movimiento deja el stock bajo cero.';
  end if;

  update public.inventory_items
  set
    current_stock = current_item.current_stock + delta,
    updated_by = p_created_by,
    updated_at = timezone('utc', now())
  where id = current_item.id;

  insert into public.inventory_movements (
    platform_id,
    item_id,
    movement_type,
    quantity_delta,
    previous_stock,
    new_stock,
    note,
    reference,
    created_by
  )
  values (
    p_platform_id,
    current_item.id,
    p_movement_type,
    delta,
    current_item.current_stock,
    current_item.current_stock + delta,
    nullif(btrim(coalesce(p_note, '')), ''),
    nullif(btrim(coalesce(p_reference, '')), ''),
    p_created_by
  )
  returning id into inserted_movement_id;

  return query
  select
    inserted_movement_id,
    current_item.id,
    current_item.current_stock,
    current_item.current_stock + delta;
end;
$$;
