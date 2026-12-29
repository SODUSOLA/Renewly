import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Modal } from "./Modal";

// A dialog holding a text field, a toggle-style button and a plain button.
function setup() {
  const onClose = vi.fn();
  render(
    <Modal title="Add" onClose={onClose}>
      <label>
        Name <input />
      </label>
      <button type="button" aria-pressed="false">
        Day 4
      </button>
      <button type="button">Next month</button>
    </Modal>,
  );
  const backdrop = screen.getByRole("dialog").parentElement!;
  return { onClose, backdrop };
}

describe("Modal", () => {
  it("closes at once when nothing was entered, including after just browsing", async () => {
    const { onClose, backdrop } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before throwing away typed text, whichever way it is closed", async () => {
    const { onClose, backdrop } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Licence");
    fireEvent.mouseDown(backdrop);
    expect(screen.getByRole("alert")).toHaveTextContent("Discard what you've entered?");
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Licence");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.keyboard("{Escape}"); // Escape on the question means "keep editing"
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("counts picking a day on the calendar as entering something", async () => {
    const { onClose, backdrop } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Day 4" }));
    fireEvent.mouseDown(backdrop);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
