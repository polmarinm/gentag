-- Row level security already keeps everyone in their own rows. This is the second
-- lock: whoever has not signed in has no business in any table, and nobody can do
-- with a table what the app never does with it.

revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- Published by a script, with its own key.
revoke insert, update, delete on public.catalog_texts, public.catalog_sentences, public.catalog_items from authenticated;
-- What happened is not rewritten.
revoke update, delete on public.events from authenticated;
-- They come with the account and go with it.
revoke insert, delete on public.profiles from authenticated;
-- Only through save_device, which keeps an eye on how many there are.
revoke insert, update on public.push_devices from authenticated;
