// Scope the public planner without deleting source snapshots or modifying ticket data.
// Detached routes, including the Croatian–Slovenian pilot, stay in the archive.
export function defaultNetworkCoverage() {
  return {
    countries: new Set(['Serbia', 'Hungary', 'Montenegro', 'Bosnia and Herzegovina']),
    includeInternational: true
  };
}

export function includedInRailScope(service, countries, scope) {
  if (!scope.includeInternational && countries.size > 1) return false;
  if (![...countries].every((country) => scope.countries.has(country))) return false;
  const pair = new Set([service.origin, service.destination]);
  if (countries.has('Hungary')) {
    return countries.size === 2 && countries.has('Serbia') && pair.has('Subotica') && pair.has('Szeged');
  }
  if (countries.has('Bosnia and Herzegovina')) {
    // Leave regional trains through Štrpci alone. Domestic Bosnian routes and
    // Sarajevo–Ploče are not connections to Serbia; archive data is preserved.
    return countries.size === 2 && countries.has('Serbia') && pair.has('Zvornik Novi');
  }
  return true;
}
