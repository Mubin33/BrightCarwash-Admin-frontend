// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("next/image", () => ({
  default: ({ src, alt, onClick, onError }: { src: string; alt: string; onClick?: () => void; onError?: () => void }) => (
    <img src={src} alt={alt} onClick={onClick} onError={onError} />
  ),
}));
vi.mock("@/components/pages/auth-pages/login/LoginFooter", () => ({
  LoginFooter: () => <footer data-testid="footer" />,
}));

import { AuthLayout } from "./AuthLayout";

beforeEach(() => h.push.mockReset());
afterEach(cleanup);

describe("AuthLayout", () => {
  it("renders the title, subtitle, children and footer", () => {
    render(
      <AuthLayout title="Welcome" subtitle="Sign in please">
        <form data-testid="child" />
      </AuthLayout>,
    );
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeTruthy();
    expect(screen.getByText("Sign in please")).toBeTruthy();
    expect(screen.getByTestId("child")).toBeTruthy();
    expect(screen.getByTestId("footer")).toBeTruthy();
  });

  it("sends the user to /login when the logo is clicked", () => {
    render(<AuthLayout title="t" subtitle="s">x</AuthLayout>);
    fireEvent.click(screen.getByAltText("Logo"));
    expect(h.push).toHaveBeenCalledWith("/login");
  });

  it("plays the supplied video", () => {
    const { container } = render(<AuthLayout title="t" subtitle="s" videoSrc="/video/v.mp4">x</AuthLayout>);
    const video = container.querySelector("video")!;
    expect(video).not.toBeNull();
    expect(video.querySelector("source")!.getAttribute("src")).toBe("/video/v.mp4");
    expect(screen.queryByAltText("Dashboard preview")).toBeNull();
  });

  it("falls back to the static image when the video errors", () => {
    const { container } = render(<AuthLayout title="t" subtitle="s" videoSrc="/video/v.mp4">x</AuthLayout>);
    fireEvent.error(container.querySelector("video")!);
    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByAltText("Dashboard preview").getAttribute("src")).toBe("/images/login-bg.png");
  });

  it("uses the static image when no video is supplied and tolerates an image error", () => {
    const { container } = render(<AuthLayout title="t" subtitle="s">x</AuthLayout>);
    expect(container.querySelector("video")).toBeNull();
    fireEvent.error(screen.getByAltText("Dashboard preview"));
    expect(screen.getByAltText("Dashboard preview")).toBeTruthy();
  });
});
