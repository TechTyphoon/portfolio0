import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        about: resolve(__dirname, "about.html"),
        work: resolve(__dirname, "work.html"),
        project: resolve(__dirname, "project.html"),
        contact: resolve(__dirname, "contact.html"),
        project2: resolve(__dirname, "project2.html"),
        project3: resolve(__dirname, "project3.html"),
        project4: resolve(__dirname, "project4.html"),
        publication1: resolve(__dirname, "publication1.html"),
        publication2: resolve(__dirname, "publication2.html"),
        publication3: resolve(__dirname, "publication3.html"),
        publication4: resolve(__dirname, "publication4.html"),
        publication5: resolve(__dirname, "publication5.html"),
      },
    },
    assetsInclude: [
      "**/*.jpeg",
      "**/*.jpg",
      "**/*.png",
      "**/*.svg",
      "**/*.gif",
    ],
    copyPublicDir: true,
  },
});
