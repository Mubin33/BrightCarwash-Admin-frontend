// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

const dyn = vi.hoisted(() => ({
  opts: null as null | { loading: () => unknown; ssr: boolean },
  loaded: null as unknown,
}));

vi.mock("react-apexcharts", () => ({
  default: (p: Record<string, unknown>) => <div data-testid="apex" data-type={String(p.type)} />,
}));
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>, opts: { loading: () => unknown; ssr: boolean }) => {
    dyn.opts = opts;
    dyn.loaded = loader();
    return (p: Record<string, unknown>) => (
      <div data-testid="apex" data-type={String(p.type)} data-height={String(p.height)} data-width={String(p.width)} />
    );
  },
}));
vi.mock("@/components/ui/Icon", () => ({
  Icon: (p: { name: string; color?: string }) => <span data-testid="icon" data-name={p.name} data-color={p.color ?? ""} />,
}));
vi.mock("@/lib/stage-utils", () => ({ getDefaultStageIcon: (n: string) => `default-${n}` }));

import { AuthFormWrapper } from "./AuthFormWrapper";
import { FormInput } from "./FormInput";
import { DataTable } from "./DataTable";
import { MetricCard } from "./MetricCard";
import { RatingStars } from "./RatingStars";
import { Stepper } from "./Stepper";
import { StageIcon } from "./StageIcon";
import { ChartCard } from "./ChartCard";

afterEach(cleanup);

describe("AuthFormWrapper", () => {
  it("renders title, subtitle, children and footer", () => {
    render(
      <AuthFormWrapper title="Sign in" subtitle="Welcome" footer={<a href="/x">Help</a>}>
        <p>body</p>
      </AuthFormWrapper>,
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByText("Welcome")).toBeTruthy();
    expect(screen.getByText("body")).toBeTruthy();
    expect(screen.getByText("Help")).toBeTruthy();
  });
  it("omits subtitle/footer when absent and keeps a spacer", () => {
    const { container } = render(
      <AuthFormWrapper title="T">
        <span>c</span>
      </AuthFormWrapper>,
    );
    expect(container.querySelector("p")).toBeNull();
    expect(container.querySelector("div.mb-6")).not.toBeNull();
  });
});

describe("FormInput", () => {
  it("links the label to the input and forwards props", () => {
    const onChange = vi.fn();
    render(<FormInput id="email" label="Email" type="email" className="x" labelClassName="y" onChange={onChange} placeholder="p" />);
    const input = screen.getByLabelText("Email") as HTMLInputElement;
    expect(input.id).toBe("email");
    expect(input.type).toBe("email");
    expect(input.className).toContain("x");
    expect(screen.getByText("Email").className).toContain("y");
    fireEvent.change(input, { target: { value: "a@example.com" } });
    expect(onChange).toHaveBeenCalled();
  });
  it("works with default class names", () => {
    render(<FormInput id="n" label="Name" />);
    expect(screen.getByLabelText("Name")).toBeTruthy();
  });
});

describe("DataTable", () => {
  type Row = { id: string; name: string; qty: number };
  const rows: Row[] = [
    { id: "a", name: "Alpha", qty: 1 },
    { id: "b", name: "Beta", qty: 2 },
  ];
  it("shows an empty state", () => {
    render(<DataTable<Row> columns={[]} data={[]} rowKey={(r) => r.id} />);
    expect(screen.getByText("No data available")).toBeTruthy();
  });
  it("renders headers, raw values and custom renderers", () => {
    const { container } = render(
      <DataTable<Row>
        className="custom"
        rowKey={(r) => r.id}
        data={rows}
        columns={[
          { key: "name", header: "Name", className: "colA" },
          { key: "qty", header: <b>Qty</b>, render: (r) => <i>{r.qty * 10}</i> },
        ]}
      />,
    );
    expect(container.firstElementChild?.className).toContain("custom");
    expect(screen.getByText("Name").className).toContain("colA");
    expect(screen.getByText("Alpha")).toBeTruthy();
    expect(screen.getByText("20").tagName).toBe("I");
    expect(container.querySelectorAll("tbody tr").length).toBe(2);
  });
});

describe("MetricCard", () => {
  const base = { heading: "Leads", value: "12", vsLabel: "vs last month" };
  it("up + percentage is green with rise icon", () => {
    render(<MetricCard data={{ ...base, changePercent: "+12.5%", changeDirection: "up" } as never} />);
    expect(screen.getByTestId("icon").getAttribute("data-name")).toBe("rise");
    expect(screen.getByText("+12.5%").className).toContain("text-[#006F1F]");
    expect(screen.getByText("vs last month")).toBeTruthy();
  });
  it("up + non-percentage is grey", () => {
    render(<MetricCard data={{ ...base, changePercent: "N/A", changeDirection: "up" } as never} />);
    expect(screen.getByText("N/A").className).toContain("text-muted");
  });
  it("down is red with fall icon", () => {
    render(<MetricCard data={{ ...base, changePercent: "-5%", changeDirection: "down" } as never} />);
    expect(screen.getByTestId("icon").getAttribute("data-name")).toBe("fall");
    expect(screen.getByText("-5%").className).toContain("text-[#FF4345]");
  });
  it("none has no icon and grey text", () => {
    render(<MetricCard data={{ ...base, changePercent: "0%", changeDirection: "none" } as never} />);
    expect(screen.queryByTestId("icon")).toBeNull();
    expect(screen.getByText("0%").className).toContain("text-muted");
  });
});

describe("RatingStars", () => {
  it("fills stars up to rating and reports the clicked value", () => {
    const onChange = vi.fn();
    const { container } = render(<RatingStars rating={3} onChange={onChange} />);
    const stars = container.querySelectorAll("svg");
    expect(stars.length).toBe(5);
    expect(stars[2].getAttribute("class")).toContain("fill-[#FFAF00]");
    expect(stars[3].getAttribute("class")).toContain("fill-[#E8E8E9]");
    fireEvent.click(screen.getAllByRole("button")[4]);
    expect(onChange).toHaveBeenCalledWith(5);
  });
  it("readonly disables the buttons and never calls onChange", () => {
    const onChange = vi.fn();
    render(<RatingStars rating={1} readonly onChange={onChange} size={10} />);
    const btn = screen.getAllByRole("button")[0] as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onChange).not.toHaveBeenCalled();
  });
  it("without onChange clicking is a safe no-op", () => {
    render(<RatingStars rating={2} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(screen.getAllByRole("button").length).toBe(5);
  });
});

describe("Stepper", () => {
  const steps = [{ id: 1 }, { id: 2 }, { id: 3 }];
  it("marks done steps with a check, current and upcoming ones with numbers", () => {
    const onStepClick = vi.fn();
    render(<Stepper steps={steps} currentStep={2} onStepClick={onStepClick} />);
    const btns = screen.getAllByRole("button");
    expect(btns[0].textContent).toBe("✓");
    expect(btns[1].textContent).toBe("2");
    expect(btns[1].className).toContain("bg-[#B23730]");
    expect(btns[2].textContent).toBe("3");
    fireEvent.click(btns[2]);
    expect(onStepClick).toHaveBeenCalledWith(3);
  });
  it("clicking without a handler does not throw", () => {
    render(<Stepper steps={steps} currentStep={1} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(screen.getAllByRole("button").length).toBe(3);
  });
});

describe("StageIcon", () => {
  it("uses the default icon when no icon supplied", () => {
    render(<StageIcon icon={null} stageName="Lost" color="#fff" size={10} className="c" />);
    const i = screen.getByTestId("icon");
    expect(i.getAttribute("data-name")).toBe("default-Lost");
    expect(i.getAttribute("data-color")).toBe("#fff");
  });
  it("loads URL icons with a pulsing placeholder until loaded", () => {
    const { container } = render(<StageIcon icon="https://example.com/i.png" stageName="New" />);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    fireEvent.load(screen.getByAltText("New icon"));
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
  it("accepts http:// URLs and falls back to the default icon on load error", () => {
    const { container } = render(<StageIcon icon="http://example.com/i.png" stageName="Won" />);
    fireEvent.error(screen.getByAltText("Won icon"));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("icon").getAttribute("data-name")).toBe("default-Won");
  });
  // A non-URL icon is a local icon name and is rendered as such
  test("renders the supplied local icon name for non-URL icons", () => {
    render(<StageIcon icon="custom-star" stageName="Won" />);
    expect(screen.getByTestId("icon").getAttribute("data-name")).toBe("custom-star");
  });
  it("falls back to the default icon for a local name that is not a plain icon name", () => {
    render(<StageIcon icon="../x) url(evil" stageName="Won" />);
    expect(screen.getByTestId("icon").getAttribute("data-name")).toBe("default-Won");
  });
});

describe("ChartCard", () => {
  it("is lazily loaded with ssr disabled and a skeleton loader", () => {
    expect(dyn.opts?.ssr).toBe(false);
    const { container } = render(<>{dyn.opts!.loading() as React.ReactElement}</>);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });
  it("loads the apexcharts module", async () => {
    const mod = (await dyn.loaded) as { default: unknown };
    expect(typeof mod.default).toBe("function");
  });
  it("renders a skeleton before mount (server markup)", () => {
    const html = renderToStaticMarkup(<ChartCard options={{}} series={[]} type="bar" height={123} className="k" />);
    expect(html).toContain("animate-pulse");
    expect(html).toContain("height:123px");
  });
  it("renders the chart with forwarded props once mounted", () => {
    render(<ChartCard options={{}} series={[1, 2]} type="donut" height={200} />);
    const chart = screen.getByTestId("apex");
    expect(chart.getAttribute("data-type")).toBe("donut");
    expect(chart.getAttribute("data-height")).toBe("200");
    expect(chart.getAttribute("data-width")).toBe("100%");
  });
  it("defaults the height to 350", () => {
    render(<ChartCard options={{}} series={[]} type="line" />);
    expect(screen.getByTestId("apex").getAttribute("data-height")).toBe("350");
  });
});
