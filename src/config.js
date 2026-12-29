/* TRÒN settings for the public site (tron.vn). The Supabase publishable key and the Google client id are
   public by design. Never put a secret key or a service_role key here. Empty values = sign-in off. */
window.TRON_CONFIG = {
  supabaseUrl: '',      // https://<project>.supabase.co
  supabaseKey: '',      // sb_publishable_…
  googleClientId: '',   // ….apps.googleusercontent.com (optional: without it Google signs in by redirect)
  ugcLyrics: true,      // true: cộng đồng được đăng bản có lời của bài có bản quyền (để tập đàn, gỡ khi chủ quyền yêu cầu). false: bài có bản quyền chỉ nhận dòng hợp âm
  contactEmail: '',     // email nhận yêu cầu gỡ bài, hiện trên trang khi chưa nối Supabase
};
