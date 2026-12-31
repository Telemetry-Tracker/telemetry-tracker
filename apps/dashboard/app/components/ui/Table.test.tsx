import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Th } from "./Table";

describe("Th", () => {
  it("is a column header by default", () => {
    expect(renderToStaticMarkup(<Th>Email</Th>)).toBe('<th scope="col">Email</th>');
  });
});