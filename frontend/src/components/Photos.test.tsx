import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { mockApi, renderApp, SIGNED_IN } from "../test/utils";
import { PhotoPicker } from "./PhotoPicker";
import { Photos } from "./Photos";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PHOTO = { id: "p1", filename: "licence.jpg", size_bytes: 10, created_at: "2026-10-01T00:00:00Z" };
const png = () => new File(["x"], "licence.png", { type: "image/png" });

describe("Photos on a document", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:photo", revokeObjectURL: () => undefined }));
  });

  it("shows existing photos and uploads a new one as a file", async () => {
    let photos = [PHOTO];
    const { fake } = mockApi({
      ...SIGNED_IN,
      "GET /documents/d1/attachments": () => ({ body: photos }),
      "GET /documents/d1/attachments/p1/file": () => ({ body: {} }),
      "GET /documents/d1/attachments/p2/file": () => ({ body: {} }),
    });
    const original = fake.getMockImplementation()!;
    const uploads: FormData[] = [];
    fake.mockImplementation(async (input, init) => {
      if (init?.method === "POST" && init.body instanceof FormData) {
        uploads.push(init.body);
        photos = [PHOTO, { ...PHOTO, id: "p2", filename: "back.jpg" }];
        return new Response(JSON.stringify(photos[1]), { status: 201 });
      }
      return original(input, init);
    });
    renderApp(<Photos documentId="d1" />);
    expect(await screen.findByRole("img", { name: "licence.jpg" })).toHaveAttribute("src", "blob:photo");
    await userEvent.upload(screen.getByLabelText("+ Add photo"), png());
    expect(await screen.findByRole("button", { name: "View back.jpg" })).toBeInTheDocument();
    expect((uploads[0].get("file") as File).name).toBe("licence.png");
  });

  it("asks before permanently removing a photo", async () => {
    const { calls } = mockApi({
      ...SIGNED_IN,
      "GET /documents/d1/attachments": () => ({ body: [PHOTO] }),
      "GET /documents/d1/attachments/p1/file": () => ({ body: {} }),
      "DELETE /documents/d1/attachments/p1": () => ({ status: 204 }),
    });
    renderApp(<Photos documentId="d1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(screen.getByText("It will be permanently deleted.")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Remove" }).at(-1)!);
    await waitFor(() => expect(calls.some((c) => c.key === "DELETE /documents/d1/attachments/p1")).toBe(true));
  });
});

describe("PhotoPicker", () => {
  it("collects chosen pictures, caps them at five and lets one be dropped", async () => {
    const onChange = vi.fn();
    const files = Array.from({ length: 4 }, (_, i) => new File(["x"], `${i}.png`, { type: "image/png" }));
    render(<PhotoPicker files={files} onChange={onChange} />);
    await userEvent.upload(screen.getByLabelText("+ Add a picture of the document"), [png(), png()]);
    expect(onChange.mock.calls[0][0]).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "Don't upload 0.png" }));
    expect(onChange.mock.calls[1][0]).toHaveLength(3);
  });
});
