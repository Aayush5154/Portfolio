import { createApp } from '../server/app.js';

const app = createApp();

/** Vercel Node.js function entry point. All /api/* requests are rewritten here. */
//. hello from aayush 

export default function handler(request, response) {
  return app(request, response);
}
