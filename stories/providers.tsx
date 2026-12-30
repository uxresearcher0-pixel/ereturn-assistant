import type { Decorator } from "@storybook/nextjs-vite";
import { ActiveFileProvider } from "@/lib/active-file";
import { DraftProvider } from "@/lib/store";
import { VaultProvider } from "@/lib/vault";

/** The app's real providers. Storybook has no server, so the vault is simply signed out. */
export const withApp: Decorator = (Story) => (
  <ActiveFileProvider>
    <DraftProvider>
      <VaultProvider>
        <Story />
      </VaultProvider>
    </DraftProvider>
  </ActiveFileProvider>
);

/** Marks the end of a play function so the axe runner checks the finished state. */
export const done = () => { document.body.dataset.playDone = "1"; };

/** Hands a file to a hidden <input type="file">, as a user picking it would. */
export function pickFile(input: HTMLInputElement, file: File) {
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
