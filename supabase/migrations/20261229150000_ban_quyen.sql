-- TRÒN: khai quyền khi đóng góp, báo vi phạm bản quyền, ẩn bài theo yêu cầu.
-- Chạy sau 20261229090000_dong_gop.sql.

-- 1. Loại quyền người đóng góp khai cho lời bài hát
--    chords: chỉ hợp âm · own: tác giả tự đăng · permit: được phép · folk: dân ca / hết hạn bảo hộ · ugc: bài có bản quyền, đăng để tập
alter table public.tron_contrib add column if not exists rights text not null default '';
alter table public.tron_songs   add column if not exists rights text not null default '';
alter table public.tron_contrib drop constraint if exists tron_contrib_rights;
alter table public.tron_contrib add constraint tron_contrib_rights check (rights in ('', 'chords', 'own', 'permit', 'folk', 'ugc'));
alter table public.tron_songs drop constraint if exists tron_songs_rights;
alter table public.tron_songs add constraint tron_songs_rights check (rights in ('', 'chords', 'own', 'permit', 'folk', 'ugc'));

-- 2. Bài bị ẩn: áp cho mọi nguồn (bảng Google Sheets, bài cộng đồng, Kho mở). Ai cũng đọc danh sách, chỉ quản trị ghi.
--    Ẩn chứ không xoá, để hiện lại được khi tranh chấp kết thúc.
create table if not exists public.tron_hidden (
  song_id text primary key check (song_id ~ '^[A-Za-z0-9_.:-]{1,120}$'),
  reason text not null default '' check (char_length(reason) <= 300),
  report_id uuid,
  hidden_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.tron_hidden enable row level security;
drop policy if exists "ai cũng đọc bài ẩn" on public.tron_hidden;
create policy "ai cũng đọc bài ẩn" on public.tron_hidden for select to anon, authenticated using (true);
drop policy if exists "quản trị ẩn bài" on public.tron_hidden;
create policy "quản trị ẩn bài" on public.tron_hidden for all to authenticated using (public.tron_is_admin()) with check (public.tron_is_admin());

-- 3. Yêu cầu gỡ bài: chủ sở hữu quyền không cần tài khoản vẫn gửi được; chỉ quản trị đọc và xử lý.
create table if not exists public.tron_reports (
  id uuid primary key default gen_random_uuid(),
  song_id text not null check (song_id ~ '^[A-Za-z0-9_.:-]{1,120}$'),
  song_title text not null default '' check (char_length(song_title) <= 200),
  role text not null check (role in ('author', 'agent', 'other')),
  name text not null check (char_length(name) between 2 and 120),
  contact text not null check (char_length(contact) between 5 and 160),
  detail text not null check (char_length(detail) between 10 and 2000),
  status text not null default 'new' check (status in ('new', 'hidden', 'rejected')),
  by uuid references auth.users(id) on delete set null,
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tron_reports_status on public.tron_reports (status, created_at desc);
alter table public.tron_reports enable row level security;
drop policy if exists "ai cũng gửi yêu cầu" on public.tron_reports;
create policy "ai cũng gửi yêu cầu" on public.tron_reports for insert to anon, authenticated with check (status = 'new');
drop policy if exists "quản trị xem yêu cầu" on public.tron_reports;
create policy "quản trị xem yêu cầu" on public.tron_reports for select to authenticated using (public.tron_is_admin());
drop policy if exists "quản trị xử lý yêu cầu" on public.tron_reports;
create policy "quản trị xử lý yêu cầu" on public.tron_reports for update to authenticated using (public.tron_is_admin()) with check (public.tron_is_admin());
drop policy if exists "quản trị xoá yêu cầu" on public.tron_reports;
create policy "quản trị xoá yêu cầu" on public.tron_reports for delete to authenticated using (public.tron_is_admin());

-- chặn gửi dồn: cùng một liên hệ tối đa 20 yêu cầu một ngày, toàn hệ thống tối đa 500 một ngày
create or replace function public.tron_reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := 'new'; new.handled_by := null; new.handled_at := null; new.created_at := now(); new.by := auth.uid();
  if (select count(*) from public.tron_reports where lower(contact) = lower(new.contact) and created_at > now() - interval '1 day') >= 20
     or (select count(*) from public.tron_reports where created_at > now() - interval '1 day') >= 500 then
    raise exception 'Đã nhận quá nhiều yêu cầu trong hôm nay, vui lòng gửi lại sau.';
  end if;
  return new;
end $$;
drop trigger if exists tron_reports_guard on public.tron_reports;
create trigger tron_reports_guard before insert on public.tron_reports for each row execute function public.tron_reports_guard();

-- Dữ liệu cá nhân trong tron_reports (tên, liên hệ) chỉ dùng để xử lý yêu cầu gỡ bài.
-- Xoá yêu cầu đã xử lý khi không còn cần cho tranh chấp, ví dụ:
-- delete from public.tron_reports where status <> 'new' and handled_at < now() - interval '1 year';
