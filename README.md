# VidyaDesk — Personal Study & Productivity Studio

All-in-one study app with:
- **NCERT CBSE Books (Class 1–12)** with full chapter notes, summaries, Q&A, revision sheets, and flip flashcards
- **Formula Sheet Generator** for Physics, Chemistry, and Maths with Recall Test Mode and print support
- **AI Chat**, **PDF Reader**, **Homework Solver**, **Smart Notes**, **Study Planner**, **Quiz Generator**, and **Voice Assistant**
- **Progress Dashboard** with streaks, weekly minutes, quiz accuracy trends, and focus timer
- **Android UI**, **API Protection**, **Backend Protections**, and **App Lock / Privacy Shield**

## Building the Android APK via GitHub Actions

1. Push/sync this repository to GitHub.
2. In your GitHub repository, open **Actions → Build Android APK** (or push to `main`).
3. Click **Run workflow** (optionally enter your deployed VidyaDesk URL as `api_base_url` so the APK connects to your live backend server for AI endpoints).
4. Once the run completes, download the **`vidyadesk-debug-apk`** artifact containing `app-debug.apk` and install it on your Android phone.

> **Tip:** To avoid entering the URL each time, save your deployed live URL as a GitHub Repository Variable named `VITE_API_BASE_URL` under **Settings → Secrets and variables → Actions → Variables**.
> For Google Sign-In inside the Android WebView or published site, make sure your deployed domain is added under Firebase Authentication authorized domains.
