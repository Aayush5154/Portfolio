# Sample resume

`samples/sample-resume.pdf` is a **synthetic, two-page resume** used to test and demo the app. Every person, company, school, metric, phone number, and URL in it is fictional.

- **Name:** Aarav Mehta (fictional)
- **Headline:** Senior Software Engineer
- **Contact:** `aarav.mehta@example.com`, `+1 (415) 555-0137`, San Francisco, CA
- **Links:** 6 HTTP(S) link annotations: LinkedIn profile, GitHub profile, three project GitHub repositories, and one Live Demo URL. The email is also a `mailto:` link annotation.
- **Page 1:** header/contact, Summary, Experience (three roles, including one internship), Education
- **Page 2:** Projects (three projects with tech stacks and links), Skills (four groups), Certifications (two), Achievements (three), and a synthetic-content disclaimer

The PDF is generated with real PDF link annotations, so it exercises both the annotation extractor and the URL-in-text fallback. The domains use `example.com` or the fictional `aarav-mehta-demo` handle, so none of the links point at a real person's profile.

## Expected result in fallback mode (no API key)

Uploading this file with the local parser produces:

- 2 pages processed
- 1 education entry
- 3 experience entries
- 3 projects
- 4 skill categories
- 2 certifications
- 3 achievements
- 6 links found

The result view shows **Built with the local parser** and the note that no Groq or Gemini API key is configured. Extracted values can change slightly if you edit the PDF or change the parser.

## Regenerating the sample

From the project root, after `npm install`:

```bash
npm run generate:sample
```

This runs `server/scripts/generateSampleResume.js`, which writes the PDF to `samples/sample-resume.pdf` (overwriting the existing file). The script uses `pdfkit`, which is a `server` devDependency and is not part of the request pipeline. If you change the script, review the generated PDF after regenerating to keep this note accurate.

## Using it

Start the app with `npm run dev`, open http://127.0.0.1:5173, and upload `samples/sample-resume.pdf` through the drop zone or file picker. Save the generated portfolio with **Download HTML** and open the saved file directly in a browser to confirm it works offline.
