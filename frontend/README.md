# SocietyHub web

React app for the Super Admin and society websites.

```sh
npm install
npm run dev     # http://localhost:5173, needs the backend running on port 3100
npm test
npm run build
```

Covers a public landing page (`/`) and what the API offers today: sign-in,
invitations, self-registration, password reset, societies, plans, members, property,
residents, join requests, settings and audit logs. Menu items under
"Coming soon" have no API yet.
Set `VITE_API_URL` if the API is on another address.

## Photos

Web-sized copies in `src/assets` of the Pexels photos in `../docs`, by Alan Cabello,
Nikoosan and Plasticlines.
