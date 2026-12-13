import { toast } from "@swapui/ui/components/toast";

// navigator.clipboard only exists on HTTPS and localhost, so plain-HTTP hosts like a tailnet URL need the old selection copy.
const copyWithSelection = (text: string) => {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  // oxlint-disable-next-line unicorn/prefer-dom-node-append -- @cloudflare/workers-types redeclares Element#append for HTMLRewriter, so append(node) fails to typecheck here.
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  return copied;
};

export const copyQuietly = async (text: string) => {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    } else if (!copyWithSelection(text)) {
      throw new Error("Copy refused");
    }
    return true;
  } catch {
    toast.error("Couldn't copy. Your browser blocked the clipboard.");
    return false;
  }
};

export const copyText = async (text: string, message: string) => {
  const copied = await copyQuietly(text);
  if (copied) {
    toast.success(message);
  }
  return copied;
};
