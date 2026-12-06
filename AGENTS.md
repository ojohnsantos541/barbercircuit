<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Database schema changes may be proposed through versioned SQL files
  in `supabase/migrations/`, committed on a dedicated GitHub branch and submitted
  as a pull request for review. Never apply a migration to the connected Supabase
  project without the user's separate, explicit approval after reviewing the exact
  SQL and its impact. A pull-request approval or merge does not authorize applying
  the migration. Before proposing a migration, inspect the current remote schema
  and migration history, preserve existing data, and document rollback/risks.
  Never run `supabase db reset`. Do not use Lovable as a prerequisite for database
  changes; the reviewed GitHub migration workflow is the approved path.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Customer Google OAuth returns through the public `/auth/google` page, validates the session and completes name/WhatsApp before navigating to an allowlisted customer destination; email/password remains available to preserve existing access and identity boundaries.
- Storage branding writes require active shop ownership; customer account linkage is writable only through trusted verified-identity functions, not owner Data API grants, to preserve suspension and identity boundaries.
- Shop logos and covers stay in private storage and use the public brand-image handler, which verifies an active shop and canonical registered object on every request with no caching; this prevents old image links bypassing suspension.
- Catalog photos stay in private buckets; resolve legacy and storage references through an uncached handler checking active shop, tenant-scoped item, and registered object on every request to revoke suspended-shop access.
- Appointment writes rely on PostgreSQL exclusion constraints (including the preparation gap) for concurrency integrity; application prechecks only improve feedback, and all owner write paths share appointmentWriteError.
- Keep tenant-scoped demonstration data behind getShopData; every entity carries shopId to ease future session-scoped access without implying real security.
- Panel routes live under src/routes/_authenticated/ (Supabase email/password via /auth); public /b/$slug stays outside the gate; root redirects to /painel.
- The signed-in owner's barbershop comes from myShopQuery (owner_user_id); panel shows onboarding until one exists. Services, Barbers and Customers read and write real rows through requireSupabaseAuth server functions; other panel lists still use demo data until migrated.
- Password recovery uses the public /reset-password route and the root auth listener; bind recovery intent to the validated user in tab storage so ordinary sessions do not render the recovery form and SDK hash cleanup does not lose recovery state.

- `/admin` is an Outlet layout with a shared administrative guard; its dashboard is `admin.index.tsx`, so child pages mount instead of being hidden by the dashboard.
- Account deletion checks recent authentication only after Supabase validates the bearer, using auth_time or timestamped interactive AMR claims, never token issuance or refresh time; this preserves the ten-minute gate across Supabase login methods.
- Account deletion scopes support cleanup to the verified user's authorship and preserves objects referenced by others; shop ownership does not authorize erasing customer evidence.
