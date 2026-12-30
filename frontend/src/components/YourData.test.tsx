import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import { RequireAuth } from "../auth/RequireAuth";
import { LoginPage } from "../pages/LoginPage";
import { mockApi, renderApp, SIGNED_IN } from "../test/utils";
import { YourData } from "./YourData";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Renders the card for a signed-in user, with a login page to land on afterwards.
async function open(routes: Parameters<typeof mockApi>[0]) {
  const api = mockApi({ ...SIGNED_IN, ...routes });
  renderApp(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/settings" element={<YourData />} />
      </Route>
    </Routes>,
    "/settings",
  );
  await screen.findByRole("heading", { name: "Your data" });
  return api;
}

describe("Your data", () => {
  it("downloads the export as a file", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:zip", revokeObjectURL: () => undefined }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { calls } = await open({ "GET /auth/me/export": () => ({ body: {} }) });
    await userEvent.click(screen.getByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(calls.some((c) => c.key === "GET /auth/me/export")).toBe(true);
  });

  it("warns, asks for the password, and confirms after deleting", async () => {
    const { calls } = await open({ "POST /auth/me/delete": () => ({ status: 204 }) });
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(screen.getByText("cannot be undone")).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Delete forever" });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Your password"), "correct-horse");
    await userEvent.click(confirm);
    expect(await screen.findByText("Your account and everything in it has been deleted.")).toBeInTheDocument();
    expect(calls.find((c) => c.key === "POST /auth/me/delete")?.body).toEqual({ password: "correct-horse" });
  });

  it("keeps the user signed in and explains a wrong password", async () => {
    await open({ "POST /auth/me/delete": () => ({ status: 403, body: { detail: "That password isn't right", code: "forbidden" } }) });
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await userEvent.type(screen.getByLabelText("Your password"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    expect(await screen.findByText("That password isn't right")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your data" })).toBeInTheDocument();
  });
});
