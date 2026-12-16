import { copyFile } from "node:fs/promises";
import { join } from "node:path";

async function recognize(pdf: string) {
  const { default: scribe } = require("scribe.js-ocr");
  const languages = ["kor", "eng"];
  await Promise.all(languages.map((language) => {
    const model = `${language}.traineddata.gz`;
    const source = require.resolve(`@tesseract.js-data/${language}/4.0.0/${model}`);
    return copyFile(source, join(process.cwd(), model));
  }));
  scribe.opt.langPath = process.cwd();
  scribe.opt.workerN = 1;
  try {
    const document = await scribe.openDocument([pdf]);
    try {
      document.deletePages(document.pageMetrics.map((_: unknown, index: number) => index).slice(1));
      await document.recognize({ langs: languages, modeAdv: "lstm" });
      process.stdout.write(await document.exportData("text", { minPage: 0, maxPage: 0 }));
    } finally {
      await document.close();
    }
  } finally {
    await scribe.terminate();
  }
}

void recognize(process.argv[2]).catch(() => {
  process.exitCode = 1;
});
