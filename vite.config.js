import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const assetsDirectory = path.resolve(projectRoot, "public/assets");
const resumeDataId = "virtual:resume-data";
const resolvedResumeDataId = `\0${resumeDataId}`;

const getResumeData = () => {
  const assetFiles = readdirSync(assetsDirectory).filter((fileName) =>
    statSync(path.join(assetsDirectory, fileName)).isFile(),
  );
  const assetNames = new Map(
    assetFiles.map((fileName) => [fileName.toLowerCase(), fileName]),
  );

  return assetFiles
    .filter(
      (fileName) =>
        path.extname(fileName).toLowerCase() === ".pdf" &&
        /resume|cv/i.test(fileName),
    )
    .map((fileName) => {
      const fileStem = path.basename(fileName, path.extname(fileName));
      const variant = fileStem
        .replace(/^.*?resume(?:[_\s-]+)?/i, "")
        .replace(/[_-]+/g, " ")
        .trim();
      const variantTitle = {
        plain: "Plain Text",
        ats: "ATS",
      }[variant.toLowerCase()] ??
        variant.replace(/\b\w/g, (letter) => letter.toUpperCase());
      const title = variant ? `${variantTitle} Resume` : "Word Template Resume";
      const downloads = [".pdf", ".doc", ".docx"].flatMap((extension) => {
        const downloadName = assetNames.get(
          `${fileStem}${extension}`.toLowerCase(),
        );

        if (!downloadName) return [];

        return [
          {
            label: `Download ${extension.slice(1).toUpperCase()}`,
            href: `/assets/${downloadName}`,
          },
        ];
      });

      return {
        title,
        description: variant
          ? `${variantTitle} resume format for recruiter review.`
          : "A feature-rich format for recruiter review, with a polished layout and clearly grouped experience.",
        previewUrl: `/assets/${fileName}`,
        downloads,
        previewNote: "Preview opens the PDF version in-browser.",
        lastUpdated: statSync(path.join(assetsDirectory, fileName)).mtime.toISOString(),
      };
    })
    .sort(
      (first, second) =>
        Date.parse(second.lastUpdated) - Date.parse(first.lastUpdated),
    );
};

const resumeDataPlugin = {
  name: "resume-file-info",
  resolveId(id) {
    return id === resumeDataId ? resolvedResumeDataId : null;
  },
  load(id) {
    if (id !== resolvedResumeDataId) return null;

    return `export const resumes = ${JSON.stringify(getResumeData())};`;
  },
  configureServer(server) {
    const onResumeAssetChange = (filePath) => {
      const resolvedPath = path.resolve(filePath);
      if (
        path.dirname(resolvedPath) !== assetsDirectory ||
        !/resume|cv/i.test(path.basename(resolvedPath))
      ) {
        return;
      }

      const module = server.moduleGraph.getModuleById(resolvedResumeDataId);
      if (module) server.moduleGraph.invalidateModule(module);
      server.ws.send({ type: "full-reload" });
    };

    server.watcher.add(assetsDirectory);
    server.watcher.on("add", onResumeAssetChange);
    server.watcher.on("change", onResumeAssetChange);
    server.watcher.on("unlink", onResumeAssetChange);
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), resumeDataPlugin],
  base: "/priyanka-portfolio/",
});
