import { describe, expect, test } from "bun:test"
import { importProgressText } from "./import-progress"

describe("importProgressText", () => {
  test("without a setup it is the plain step", () => {
    expect(importProgressText(undefined, "Uploading")).toEqual({ step: "Uploading", detail: "" })
    expect(importProgressText({ phase: "" }, "Uploading")).toEqual({ step: "Uploading", detail: "" })
  })

  test("the toolchain, the crates and the build each say what they do", () => {
    expect(importProgressText({ phase: "toolchain", line: "rust: downloading rustup-init" }, "x")).toEqual({
      step: "Installing the Rust toolchain (first start only)",
      detail: "rust: downloading rustup-init",
    })
    expect(importProgressText({ phase: "fetch" }, "x").step).toBe("Downloading crates")
    expect(importProgressText({ phase: "build", compiled: 0 }, "x").step).toBe("Compiling the project")
    expect(importProgressText({ phase: "build", compiled: 212, line: "Compiling serde v1.0.200" }, "x")).toEqual({
      step: "Compiling the project: 212 crates so far",
      detail: "serde v1.0.200",
    })
  })
})
