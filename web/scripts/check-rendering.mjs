import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const sourceRoot = fileURLToPath(new URL("../src/", import.meta.url));
const htmlSinks = new Set([
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "dangerouslySetInnerHTML",
]);
const evaluation = new Set(["eval", "Function"]);
const findings = [];

function staticName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (
    ts.isElementAccessExpression(expression) &&
    ts.isStringLiteralLike(expression.argumentExpression)
  ) {
    return expression.argumentExpression.text;
  }
}

function inspect(file, path) {
  function visit(node) {
    let name;
    if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) {
      const property = node.name.getText(file).replace(/^["']|["']$/g, "");
      if (htmlSinks.has(property)) name = property;
    } else if (
      ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node)
    ) {
      const property = staticName(node);
      if (htmlSinks.has(property)) name = property;
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = staticName(node.expression);
      if (evaluation.has(callee)) name = callee;
    }
    if (name) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
      findings.push(`${relative(sourceRoot, path)}:${line + 1} ${name}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}

async function scan(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await scan(path);
    else if (/\.[jt]sx?$/.test(entry.name)) {
      inspect(
        ts.createSourceFile(
          path,
          await readFile(path, "utf8"),
          ts.ScriptTarget.Latest,
          true,
        ),
        path,
      );
    }
  }
}

await scan(sourceRoot);
if (findings.length) {
  console.error(findings.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Rendering source uses no prohibited HTML or evaluation sinks.");
}
