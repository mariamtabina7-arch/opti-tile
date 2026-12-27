# Opti-Tile Dashboard

## Running on a new machine
1. Extract this folder and open a terminal inside it.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the local dev server:
   ```bash
   npm run dev
   ```
4. Build for production (Cloudflare Workers / Pages):
   ```bash
   npm run build
   ```
   Then upload only the generated `dist` folder.

## Using only App.jsx inside an existing Vite project
Copy `src/App.jsx` into your existing project's `src/App.jsx` (replacing the old file), then run `npm run build` and redeploy `dist`.

## Notes
- Table queried: `Opti-tile` on Supabase.
- Dashboard features no emojis and includes inline Arabic comments explaining each section (comments are ignored at build time and do not appear in the UI).
- Batch mode labels, alert threshold (default 20%), lighting warning threshold (default 50%), and camera stream URL are stored in browser `localStorage`.
