import { useBranding } from "../branding/BrandingContext";

export function BrandMark() {
  const { branding } = useBranding();
  return (
    <span className={`brand__mark${branding.logoUrl ? " brand__mark--logo" : ""}`} aria-hidden="true">
      {branding.logoUrl ? <img src={branding.logoUrl} alt="" /> : "ST"}
    </span>
  );
}
