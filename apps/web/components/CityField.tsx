/**
 * City picker. With one city (Pune for now) there is nothing to choose: the city is shown
 * as text and sent in a hidden field. With more cities it becomes a normal dropdown again.
 */
export function CityField({
  id,
  cities,
  defaultValue,
  label = 'City',
  name = 'city',
}: {
  id: string;
  cities: readonly string[];
  defaultValue?: string;
  label?: string;
  name?: string;
}) {
  if (cities.length === 1) {
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input id={id} value={cities[0]} readOnly disabled aria-readonly />
        <input type="hidden" name={name} value={cities[0]} />
      </div>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} defaultValue={defaultValue ?? cities[0]}>
        {cities.map((c) => <option key={c}>{c}</option>)}
      </select>
    </div>
  );
}
