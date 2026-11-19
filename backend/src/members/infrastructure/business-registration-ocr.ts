import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { readBusinessRegistration } from "../domain/business-registration";

const run = promisify(execFile);

@Injectable()
export class BusinessRegistrationOcr {
  private active = false;

  async read(pdf: Buffer) {
    if (this.active) {
      throw new ServiceUnavailableException("지금은 PDF를 읽을 수 없어요. 잠시 후 다시 시도하거나 직접 입력해 주세요.");
    }
    this.active = true;
    let directory: string | undefined;
    try {
      directory = await mkdtemp(join(tmpdir(), "pharmacy-business-"));
      const file = join(directory, "document.pdf");
      await writeFile(file, pdf, { mode: 0o600 });
      const worker = join(__dirname, "business-registration-ocr-worker.js");
      const { stdout } = await run(process.execPath, [worker, file], {
        cwd: directory,
        timeout: 60_000,
        killSignal: "SIGKILL",
      });
      const fields = readBusinessRegistration(stdout);
      if (Object.keys(fields).length === 0) throw new Error("No readable fields");
      return fields;
    } catch {
      throw new UnprocessableEntityException("PDF에서 사업자 정보를 읽지 못했어요. 파일을 확인하거나 직접 입력해 주세요.");
    } finally {
      try {
        if (directory) await rm(directory, { recursive: true, force: true });
      } finally {
        this.active = false;
      }
    }
  }
}
