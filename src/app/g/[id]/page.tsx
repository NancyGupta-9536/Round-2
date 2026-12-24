import type { Metadata } from "next";
import { GroupPage } from "@/components/group-page";

// The address of this page is the key to the group order, so keep it out of search engines and Referer headers.
export const metadata: Metadata = {
  title: "Group order on Twiggy", description: "Add your dish to a friend's order.", robots: { index: false }, referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GroupPage id={(await params).id} />;
}
