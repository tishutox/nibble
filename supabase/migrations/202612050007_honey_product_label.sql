alter table public.products drop constraint products_labels_valid;

alter table public.products add constraint products_labels_valid check (
  cardinality(labels) <= 12 and coalesce(array_ndims(labels), 1) = 1
  and labels <@ array['pork', 'beef', 'poultry', 'fish', 'egg', 'milk', 'honey', 'nuts', 'wheat', 'nut-free', 'gluten-free', 'vegan']::text[]
);
