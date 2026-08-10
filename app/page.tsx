import Talk from "@/components/Talk";
import { scriptLines } from "@/lib/conversation";

export const dynamic = "force-dynamic";

export default function Home() {
  const thinkingLines = scriptLines("thinking");
  return <Talk thinkingLines={thinkingLines} />;
}
