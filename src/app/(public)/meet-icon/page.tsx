import { MeetIconExperience } from "@/components/meet-icon/meet-icon-experience";
import { breadcrumbSchema, indexable, organizationSchema, pageMetadata, serializeSchema } from "@/lib/seo";
import { getMeetIconPageData } from "@/server/meet-icon/meet-icon-data";
import { getContactSettings } from "@/server/site/contact-settings";

export const metadata = pageMetadata(
  "Meet ICON",
  "Discover ICON's verified 38-year story, company journey, technology, manufacturing process, surface innovation and global presence.",
  "/meet-icon",
  true,
);

export const dynamic = "force-dynamic";

export default async function MeetIconPage() {
  const [{ content }, contactSettings] = await Promise.all([getMeetIconPageData(), getContactSettings()]);

  return (
    <>
      {indexable ? (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSchema(organizationSchema(contactSettings)) }} />
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeSchema(breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Meet ICON", path: "/meet-icon" }])) }} />
        </>
      ) : null}
      <MeetIconExperience content={content} contactUnits={contactSettings.units} />
    </>
  );
}
