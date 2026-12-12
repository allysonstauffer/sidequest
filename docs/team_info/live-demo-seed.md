# Live demo content

The live Supabase project contains six fictional, clearly
labeled demo creators, 12 image projects, and six future sample
sidequests. The sidequests say that no real meetup is scheduled.

Run `node scripts/seed-live-demo.mjs` for a read-only preview.
Run `node scripts/seed-live-demo.mjs --apply` to create or
refresh the same records. The script reads the server-side
Supabase key from `packages/sidequest-backend/.env`; never move
that key into frontend code. It uses stable project and
sidequest IDs, so repeating `--apply` does not add duplicate
posts.

Demo accounts use `@example.invalid` addresses, have no
passwords, and are not intended for sign-in. Images are
downloaded from free Unsplash photo pages, credited in project
descriptions, and uploaded into the app's public Storage
buckets. Their source pages are:

| Creator               | Photo 1                                                    | Photo 2                                                         |
| --------------------- | ---------------------------------------------------------- | --------------------------------------------------------------- |
| `demo_maya_ceramics`  | [Tuan Nguyen](https://unsplash.com/photos/_fxvuMucGDs)     | [Cuong Duyen Ceramics](https://unsplash.com/photos/MJufRv_xdgQ) |
| `demo_jules_bakes`    | [Kate Tepla](https://unsplash.com/photos/3BTqX4NJqXg)      | [Timothy James](https://unsplash.com/photos/Z6_C01CyDyE)        |
| `demo_nora_grows`     | [Annie Spratt](https://unsplash.com/photos/QzkCUPgCszs)    | [Lara John](https://unsplash.com/photos/13Ibg6pVQP4)            |
| `demo_theo_trails`    | [Spencer Plouzek](https://unsplash.com/photos/Y1dnwZRg9k0) | [Filip Kvasnak](https://unsplash.com/photos/uqG-p4lBxwk)        |
| `demo_ari_watercolor` | [Vitaly Gariev](https://unsplash.com/photos/Q6sCmqlV2m8)   | [Katie Goertzen](https://unsplash.com/photos/m52KRYJ6fLE)       |
| `demo_lena_frames`    | [Adam Borkowski](https://unsplash.com/photos/z0FZkW71Zzw)  | [Andrew S](https://unsplash.com/photos/pbeDz_enMfY)             |

The source photos are subject to the
[Unsplash License](https://unsplash.com/license). The seed does
not require a local Supabase server; it writes to the Supabase
project configured by the backend environment file.
