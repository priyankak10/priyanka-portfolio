import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const resumeDirectory = path.resolve(projectRoot, "public/assets/resume");
const resumeDataId = "virtual:resume-data";
const resolvedResumeDataId = `\0${resumeDataId}`;

const getResumeData = () => {
  const resumeFiles = readdirSync(resumeDirectory)
    .filter((fileName) => {
      const filePath = path.join(resumeDirectory, fileName);
      return (
        statSync(filePath).isFile() &&
        [".pdf", ".doc", ".docx"].includes(
          path.extname(fileName).toLowerCase(),
        )
      );
    })
    .reduce((groups, fileName) => {
      const extension = path.extname(fileName).toLowerCase();
      const fileStem = path.basename(fileName, path.extname(fileName));
      const key = fileStem.toLowerCase();
      const group = groups.get(key) ?? { fileStem, files: [] };
      group.files.push({
        fileName,
        extension,
        modifiedAt: statSync(path.join(resumeDirectory, fileName)).mtime,
      });
      groups.set(key, group);
      return groups;
    }, new Map());

  return [...resumeFiles.values()]
    .map(({ fileStem, files }) => {
      const variant = fileStem
        .replace(/^.*?(?:resume|cv)(?:[_\s-]+)?/i, "")
        .replace(/[_-]+/g, " ")
        .trim();
      const variantTitle = {
        plain: "Plain Text",
        ats: "ATS",
      }[variant.toLowerCase()] ??
        variant.replace(/\b\w/g, (letter) => letter.toUpperCase());
      const baseTitle = fileStem
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
        .replace(/\bAts\b/g, "ATS");
      const title = /(?:resume|cv)/i.test(fileStem)
        ? variant
          ? `${variantTitle} Resume`
          : "Word Template Resume"
        : baseTitle;
      const pdfFile = files.find((file) => file.extension === ".pdf");
      const downloads = files.map(({ fileName, extension }) => ({
        label: `Download ${extension.slice(1).toUpperCase()}`,
        href: `/assets/resume/${fileName}`,
      }));
      const lastUpdated = new Date(
        Math.max(...files.map((file) => file.modifiedAt.getTime())),
      );

      return {
        title,
        description: `${title} for recruiter review.`,
        previewUrl: pdfFile ? `/assets/resume/${pdfFile.fileName}` : null,
        downloads,
        previewNote: "Preview opens the PDF version in-browser.",
        lastUpdated: lastUpdated.toISOString(),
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
    const onResumeFileChange = (filePath) => {
      const resolvedPath = path.resolve(filePath);
      if (path.dirname(resolvedPath) !== resumeDirectory) {
        return;
      }

      const module = server.moduleGraph.getModuleById(resolvedResumeDataId);
      if (module) server.moduleGraph.invalidateModule(module);
      server.ws.send({ type: "full-reload" });
    };

    server.watcher.add(resumeDirectory);
    server.watcher.on("add", onResumeFileChange);
    server.watcher.on("change", onResumeFileChange);
    server.watcher.on("unlink", onResumeFileChange);
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), resumeDataPlugin],
  base: "/priyanka-portfolio/",
});
