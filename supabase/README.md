# CMS setup — Supabase + Vercel

The CMS lives at **`/admin`** on the website (for example `https://alphapine.in/admin`).
Admins use it to manage:

| Area | What you can do |
|---|---|
| **Responses** | Every submission from the Request a Quote pop-up, the contact form and the TDS / MSDS form. Filter by form, status and date; search; sort; open one to see all fields; set a status (New, In progress, Responded, Closed, Spam); add internal notes; reply by email or WhatsApp; bulk-update; export to CSV. |
| **Products** | The catalogue grid and every product page: edit every field, reorder the grid, hide or show products, duplicate, add or delete products. |
| **FAQs** | Add, edit, reorder, hide or delete questions. |
| **Page content & forms** | Catalogue and FAQ section headings and intros; form titles, button labels, inquiry-type options, the TDS / MSDS confirmation message and the consent text. |
| **Settings** | The Vercel Deploy Hook used by **Publish to website**; email notifications for new submissions; how to add admins and employees. |

**Two roles.** The database enforces these rules, not just the screens, so they hold even if
someone bypasses the CMS and calls Supabase directly.

| | Admin | Employee |
|---|---|---|
| View responses, products, FAQs, page content | Yes | Yes |
| Export responses to CSV | Yes | Yes |
| Reorder products and FAQs (**Save order**) | Yes | Yes |
| Edit, add, hide, duplicate or delete anything | Yes | No |
| Change a response's status or notes | Yes | No |
| **Publish to website**, Deploy Hook | Yes | No |

An employee's new order is saved in the CMS and goes live the next time an admin publishes.

**How publishing works.** Saving in the CMS stores the change in Supabase immediately, but the
public site does not change yet. Click **Publish to website** and Vercel rebuilds the static
pages from the CMS, usually within 1–2 minutes. Form responses are different: they appear in
**Responses** the moment a visitor submits.

---

## One-time setup (about 15 minutes)

### 1. Create the Supabase project
1. Sign up at **supabase.com**, then click **New project**.
2. Name it `alphapine`. Set a strong database password and keep it somewhere safe (it is not
   needed for the website). Choose the region closest to your customers, e.g. **Mumbai (ap-south-1)**.

### 2. Create the tables and load today's content
1. In the project, open **SQL Editor → New query**.
2. Paste all of [`schema.sql`](schema.sql) and click **Run**.
3. Open a new query, paste all of [`seed.sql`](seed.sql) and click **Run**. This loads the
   16 products, 8 FAQs and section copy exactly as they are on the site today.

Both files are safe to run again: they never overwrite content already in the CMS.

### 3. Create the admin login(s)
1. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
   Admins are added only by you.
2. **Authentication → Users → Add user → Create new user**: enter the admin's email and a
   password, tick **Auto Confirm User**, and save.
3. **SQL Editor**, run (with that email):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'admin@yourcompany.com';
   ```
   Repeat steps 2–3 for each admin. For an **employee** (view and reorder only), create the
   user the same way, then run:
   ```sql
   insert into public.admins (user_id, role)
   select id, 'employee' from auth.users where email = 'employee@yourcompany.com';
   ```
   To change someone's role later:
   ```sql
   update public.admins set role = 'admin'   -- or 'employee'
   where user_id = (select id from auth.users where email = 'person@yourcompany.com');
   ```
   To remove anyone's access, delete the user under **Authentication → Users**.
4. **Authentication → URL Configuration**: set **Site URL** to `https://<your-domain>/admin`
   and add the same address under **Redirect URLs**. Password-reset emails link there.

### 4. Connect the website (Vercel)
1. In Supabase, open **Project Settings → API** (or **Data API / API Keys**) and copy:
   - **Project URL**, e.g. `https://abcdxyz.supabase.co`
   - the **anon / public** key

   Never use the **service_role** (secret) key anywhere on the website.
2. In Vercel, open **Project → Settings → Environment Variables** and add both, for
   **Production** and **Preview**:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | the Project URL |
   | `SUPABASE_ANON_KEY` | the anon / public key |

3. Redeploy: **Deployments → … on the latest → Redeploy**.

The anon key is designed to be public: it is shipped to browsers so the forms can submit. What
it can do is limited by the access rules in `schema.sql`. Visitors can only *add* responses.
They can never read them, and they cannot change content.

### 5. Turn on the Publish button
1. In Vercel, open **Project → Settings → Git → Deploy Hooks**. Create a hook named `CMS publish`
   for branch `main`, then copy its URL.
2. Open `https://<your-domain>/admin`, sign in, go to **Settings**, paste the URL and click **Save**.

### 6. Email notifications for new form submissions
Every new Request a Quote, contact / brochure and TDS / MSDS submission is emailed to the
addresses you choose, in addition to appearing in **Responses**. Replying to the email answers
the customer directly (the email's Reply-To is the customer's address). The database sends
the email itself, so it works no matter which page or device the visitor used.

1. **Create a Resend account** at **resend.com**. The free plan covers 3,000 emails a month
   (100 a day).
2. **Verify your domain:** **Resend → Domains → Add domain**, enter `alphapineandaromatics.com`.
   Resend lists a few DNS records (TXT / MX). Add them where the domain's DNS is managed
   (your domain registrar or hosting panel), then click **Verify** in Resend. This usually
   takes minutes, but can take a few hours. Until it is verified, Resend refuses to send, and
   CMS → Settings shows that reason.
3. **Create an API key:** **Resend → API Keys → Create API key**. Choose permission
   **Sending access** and restrict it to your domain. Copy the key (it starts with `re_`).
4. **Supabase → SQL Editor:** paste all of [`notifications.sql`](notifications.sql) and click
   **Run**. This also switches on Supabase's `pg_net` extension, which the database uses to
   call Resend.
5. **`/admin` → Settings → Email notifications:**
   - **Send to:** one address per line. `reachus@alphapineandaromatics.com` is filled in;
     add the other company addresses.
   - **Sender:** leave blank for `Alphapine Website <notifications@alphapineandaromatics.com>`.
     If you change it, the address must be on the domain you verified.
   - **Resend API key:** paste the key and click **Save**.
6. Click **Send test email** and check each inbox, including spam folders. The CMS shows
   whether Resend accepted it. **Recent notifications** shows the result for every
   submission, with Resend's reason if one was refused.

How it behaves:
- A submission is always saved, even if the email fails or Resend is down.
- The API key is stored encrypted in Supabase Vault. The CMS can replace it but never show it,
  and it never reaches the website.
- Only admins see or change these settings.
- At most 60 notification emails are sent per hour. This protects your Resend quota if a bot
  floods the forms; any extra submissions are still saved in Responses.
- The chat assistant hands visitors over to WhatsApp, which already notifies your phone, so it
  sends no email.

Setup is complete. Make a small edit (for example an FAQ), click **Publish to website** and
check the live site after about 2 minutes.

---

## Upgrading a CMS that is already set up

When the site code changes the access rules or bundled content, run these once in
**SQL Editor**. Each is safe to run again.

1. **Roles (admin / employee), added 29 Nov 2026:** paste all of [`schema.sql`](schema.sql)
   and click **Run**. Everyone already in `admins` stays an admin. Then add employees as in
   step 3 above.
2. **Content updates, 29 Nov 2026:** paste [`updates/2026-11-29-content.sql`](updates/2026-11-29-content.sql)
   and click **Run**. It adds the local-sourcing note to the feedstock FAQ, rewrites the
   packaging FAQ, and removes "Product quote" and "Technical datasheet / CoA" from the inquiry
   types. Your CMS content overrides the code, so these changes reach the live site only after
   this runs (or after the same edits are made in `/admin`), followed by **Publish to website**.
3. **Email notifications, 30 Nov 2026:** follow step 6 above.

---

## Things to know

- **Supabase free plan pauses inactive projects** (after about a week with no activity). While
  paused:
  - Form responses cannot be saved. Visitors automatically get the "send by email / WhatsApp"
    option instead, so no enquiry is lost.
  - Deploys stop with a clear error, so the live site stays on its last good version instead of
    reverting to old content.

  Restore the project from the Supabase dashboard, or use a paid plan to avoid pausing.
  `CMS_ALLOW_FALLBACK=1` in Vercel makes a deploy use the bundled `src/data` content instead.
- **Without the Supabase variables** the site builds exactly as before, from `src/data`, and
  `/admin` shows "CMS not connected".
- **Back-ups:** export responses any time with **Export CSV**. Supabase also has
  **Database → Backups** (daily on paid plans).
- **Spam:** the forms include a hidden field that bots fill in and people never see; those
  submissions are discarded. Mark any remaining junk as **Spam** in Responses.
- **Product fields** match `src/data/products.mjs` one to one. Illustration fields (molecule,
  source and process drawings, icons, physical form) are dropdowns, so only drawings the site
  can render can be chosen. **Advanced — raw data (JSON)** in the product editor shows every
  field. A product saved with required fields missing is skipped at build time and named in the
  Vercel build log; it is not published broken.
- **Changing a product's URL slug** changes its page address. Old links to it stop working.
- **Updating the bundled defaults:** after editing `src/data` in code, run `npm run cms:seed`
  to regenerate `seed.sql`. It only adds rows that do not exist yet.
