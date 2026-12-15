import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        work: resolve(__dirname, "work.html"),
        freelance: resolve(__dirname, "freelance.html"),
        research: resolve(__dirname, "research.html"),
        blog: resolve(__dirname, "blog.html"),
        blogAndroidBankingTrojan: resolve(__dirname, "blog/android-banking-trojan.html"),
        blogGithubSuspension: resolve(__dirname, "blog/github-account-suspension.html"),
        blogPdfRedaction: resolve(__dirname, "blog/pdf-redaction.html"),
        blogAiNewsRanking: resolve(__dirname, "blog/ai-news-ranking.html"),
        about: resolve(__dirname, "about.html"),
        contact: resolve(__dirname, "contact.html"),
        circuitsaathi: resolve(__dirname, "circuitsaathi.html"),
        project: resolve(__dirname, "project.html"),
        project2: resolve(__dirname, "project2.html"),
        project3: resolve(__dirname, "project3.html"),
        project4: resolve(__dirname, "project4.html"),
        publication1: resolve(__dirname, "publication1.html"),
        publication2: resolve(__dirname, "publication2.html"),
        publication3: resolve(__dirname, "publication3.html"),
        publication4: resolve(__dirname, "publication4.html"),
        publication5: resolve(__dirname, "publication5.html"),
        notfound: resolve(__dirname, "404.html"),
      },
    },
  },
});
