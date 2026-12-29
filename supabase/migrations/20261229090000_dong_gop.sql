-- TRÒN: đóng góp và bài đã duyệt. Người lạ đăng nhập (Google, Facebook) mới gửi được; chỉ quản trị duyệt.

create table if not exists public.tron_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text default '',
  created_at timestamptz not null default now()
);
alter table public.tron_admins enable row level security;

create or replace function public.tron_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tron_admins where user_id = auth.uid())
$$;
grant execute on function public.tron_is_admin() to anon, authenticated;

drop policy if exists "admin tự xem" on public.tron_admins;
create policy "admin tự xem" on public.tron_admins for select to authenticated using (user_id = auth.uid() or public.tron_is_admin());

-- bài đã duyệt: ai cũng đọc, chỉ quản trị ghi
create table if not exists public.tron_songs (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  title text not null check (char_length(title) between 1 and 200),
  artist text not null default '' check (char_length(artist) <= 200),
  cat text not null default 'Khác' check (char_length(cat) <= 60),
  key text not null default '' check (char_length(key) <= 8),
  bpm int not null default 90 check (bpm between 30 and 260),
  time text not null default '4/4' check (time ~ '^[0-9]{1,2}/[0-9]{1,2}$'),
  capo int not null default 0 check (capo between 0 and 9),
  text text not null check (char_length(text) between 1 and 30000),
  yt text not null default '' check (yt = '' or yt ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'),
  license text not null default '' check (char_length(license) <= 120),
  by uuid references auth.users(id) on delete set null,
  from_contrib uuid,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tron_songs enable row level security;
drop policy if exists "ai cũng đọc bài" on public.tron_songs;
create policy "ai cũng đọc bài" on public.tron_songs for select to anon, authenticated using (true);
drop policy if exists "quản trị ghi bài" on public.tron_songs;
create policy "quản trị ghi bài" on public.tron_songs for all to authenticated using (public.tron_is_admin()) with check (public.tron_is_admin());

-- đóng góp: người đăng nhập gửi của mình, xem của mình; quản trị xem và duyệt tất cả
create table if not exists public.tron_contrib (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new', 'edit')),
  song_id text not null check (song_id ~ '^[a-z0-9-]{1,80}$'),
  base_title text not null default '' check (char_length(base_title) <= 200),
  title text not null check (char_length(title) between 1 and 200),
  artist text not null default '' check (char_length(artist) <= 200),
  cat text not null default 'Khác' check (char_length(cat) <= 60),
  key text not null default '' check (char_length(key) <= 8),
  bpm int not null default 90 check (bpm between 30 and 260),
  time text not null default '4/4' check (time ~ '^[0-9]{1,2}/[0-9]{1,2}$'),
  capo int not null default 0 check (capo between 0 and 9),
  text text not null check (char_length(text) between 1 and 30000),
  yt text not null default '' check (yt = '' or yt ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'),
  license text not null default '' check (char_length(license) <= 120),
  note text not null default '' check (char_length(note) <= 300),
  by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  by_name text not null default '' check (char_length(by_name) <= 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tron_contrib_status on public.tron_contrib (status, created_at desc);
create index if not exists tron_contrib_by on public.tron_contrib (by, created_at desc);
alter table public.tron_contrib enable row level security;
drop policy if exists "gửi của mình" on public.tron_contrib;
create policy "gửi của mình" on public.tron_contrib for insert to authenticated with check (by = auth.uid() and status = 'pending');
drop policy if exists "xem của mình hoặc quản trị" on public.tron_contrib;
create policy "xem của mình hoặc quản trị" on public.tron_contrib for select to authenticated using (by = auth.uid() or public.tron_is_admin());
drop policy if exists "quản trị duyệt" on public.tron_contrib;
create policy "quản trị duyệt" on public.tron_contrib for update to authenticated using (public.tron_is_admin()) with check (public.tron_is_admin());
drop policy if exists "xoá bản chờ của mình" on public.tron_contrib;
create policy "xoá bản chờ của mình" on public.tron_contrib for delete to authenticated using ((by = auth.uid() and status = 'pending') or public.tron_is_admin());

-- chặn gửi dồn: mỗi người tối đa 30 đóng góp một ngày; người gửi không tự đặt trạng thái
create or replace function public.tron_contrib_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.by := auth.uid(); new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null; new.created_at := now();
    if (select count(*) from public.tron_contrib where by = new.by and created_at > now() - interval '1 day') >= 30 then
      raise exception 'Bạn đã gửi 30 đóng góp hôm nay, mai gửi tiếp nhé.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tron_contrib_guard on public.tron_contrib;
create trigger tron_contrib_guard before insert on public.tron_contrib for each row execute function public.tron_contrib_guard();

-- Cấp quyền quản trị (chạy tay trong SQL Editor, thay email):
-- insert into public.tron_admins (user_id) select id from auth.users where email = 'email-cua-anh@gmail.com';
