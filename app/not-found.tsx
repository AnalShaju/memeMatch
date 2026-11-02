import MessagePage from "@/components/MessagePage";

export default function NotFound() {
  return (
    <MessagePage code="404" title="No meme here">
      That page does not exist. Maybe it was never a meme to begin with.
    </MessagePage>
  );
}
