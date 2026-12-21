export type VenueProfileFields = {
  name: string;
  description: string;
  district: string;
  address: string;
  phone: string | null;
  coverUrl: string | null;
  cuisineTags: string[];
};

export type VenueProfileCompleteness = {
  percent: number;
  completeFields: number;
  totalFields: number;
  missingFields: Array<keyof VenueProfileFields>;
};

export function getVenueProfileCompleteness(profile: VenueProfileFields): VenueProfileCompleteness {
  const checks: Array<[keyof VenueProfileFields, boolean]> = [
    ["name", profile.name.trim().length >= 2],
    ["description", profile.description.trim().length >= 20],
    ["district", profile.district.trim().length >= 2],
    ["address", profile.address.trim().length >= 3],
    ["phone", typeof profile.phone === "string" && /^\\+994\\d{9}$/.test(profile.phone)],
    ["coverUrl", typeof profile.coverUrl === "string" && /^https:\\/\\//i.test(profile.coverUrl)],
    ["cuisineTags", Array.isArray(profile.cuisineTags) && profile.cuisineTags.some((tag) => tag.trim().length > 0)],
  ];
  const missingFields = checks.filter(([, complete]) => !complete).map(([field]) => field);
  const completeFields = checks.length - missingFields.length;
  return {
    percent: Math.round((completeFields / checks.length) * 100),
    completeFields,
    totalFields: checks.length,
    missingFields,
  };
}
