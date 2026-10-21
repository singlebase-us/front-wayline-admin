import { Outlet } from "@tanstack/react-router";
import { Suspense, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { RouteContentOutlet } from "./components/layout/app-shell";
import { router } from "./router";

describe("router shell loading boundary", () => {
  it("keeps the root outlet stable while authenticated route chunks load", () => {
    const RootComponent = router.routeTree.options.component as () => ReactElement;

    expect(RootComponent().type).toBe(Outlet);
  });

  it("places the lazy-route fallback inside the persistent workspace content", () => {
    const content = RouteContentOutlet() as ReactElement<{
      children: ReactElement;
      className: string;
    }>;

    expect(content.type).toBe("main");
    expect(content.props.className).toBe("wl-content");
    expect(content.props.children.type).toBe(Suspense);
  });
});
