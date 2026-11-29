-- One-time content update (29 Nov 2026). Run in Supabase → SQL Editor if your CMS was loaded
-- from seed.sql before this date. Safe to run more than once. Publish from /admin afterwards.

-- FAQ "What is your manufacturing feedstock and process?": add the local-sourcing commitment
update public.faqs set answer = answer || ' ' || $cms$We support the local economy by sourcing our Gum Turpentine Oil (GTO) from Himalayan states such as Himachal Pradesh and Uttarakhand. By purchasing from these regional sources and manufacturing our products in India, we proudly contribute to the local value chain and offer products made in India.$cms$
where question = 'What is your manufacturing feedstock and process?' and answer not like '%Himalayan%';

-- FAQ "How is packaging handled for bulk shipments?": sealed, brand-new containers (no product examples)
update public.faqs set answer = $cms$Every material is packed and sealed in brand-new containers of various sizes to protect the quality and chemistry of our products. Container type and size are confirmed with each quotation according to product, volume and destination.$cms$
where question = 'How is packaging handled for bulk shipments?';

-- Request a Quote / contact forms: remove "Product quote" and "Technical datasheet / CoA" from Inquiry Type
update public.site_content
set value = jsonb_set(value, '{inquiry_types}', coalesce((
  select jsonb_agg(t) from jsonb_array_elements(value->'inquiry_types') t
  where t #>> '{}' not in ('Product quote', 'Technical datasheet / CoA')), '[]'::jsonb))
where key = 'quote_form' and value ? 'inquiry_types';
