import { describe, expect, it, vi } from "vitest";
import { notifyProjectRemoved, setProjectRemovedListener } from "./projectTasksBridge";

describe("projectTasksBridge", () => {
  it("notifica o listener ao apagar projecto", () => {
    const fn = vi.fn();
    setProjectRemovedListener(fn);
    notifyProjectRemoved("proj-1");
    expect(fn).toHaveBeenCalledWith("proj-1");
    setProjectRemovedListener(null);
  });
});