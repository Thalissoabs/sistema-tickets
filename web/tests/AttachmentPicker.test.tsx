import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AttachmentPicker } from "../src/components/AttachmentPicker";

function file(name: string, content = "hello", type = "text/plain"): File {
  return new File([content], name, { type });
}

describe("AttachmentPicker", () => {
  it("adds valid files and reports an unsupported type", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <AttachmentPicker id="files" files={[]} onChange={onChange} />,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    await user.upload(input, file("notes.txt"));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: "notes.txt" })]);

    onChange.mockClear();
    fireEvent.change(input, { target: { files: [file("malware.exe", "MZ")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("unsupported");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("removes a selected file", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const selected = file("report.pdf", "%PDF-1.4", "application/pdf");
    render(<AttachmentPicker id="files" files={[selected]} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Remove report.pdf" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
