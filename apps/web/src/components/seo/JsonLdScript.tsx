import { serializeJsonLd, type JsonLdObject } from "@/lib/json-ld";

export interface JsonLdScriptProps {
  data: JsonLdObject;
}

export function JsonLdScript({ data }: JsonLdScriptProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serializeJsonLd(data),
      }}
    />
  );
}
