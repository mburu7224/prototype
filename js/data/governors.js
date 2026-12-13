const freezeObject = (value) => Object.freeze(value);

function makeArea(areaId, name, congregationNames) {
  return freezeObject({
    governorAreaId: areaId,
    name,
    congregations: Object.freeze(congregationNames.map((nameValue) => freezeObject({
      congregationId: `${areaId}-${nameValue.toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}`,
      name: nameValue,
      governorAreaId: areaId
    })))
  });
}

const areas = [
  makeArea("gov-nairobi", "Nairobi Governor", ["Eastleigh", "Ruiru", "Kiambu", "Gachie", "Kiserian", "Rongai", "Juja", "Thika", "Kenol", "Nembu", "Athi River", "Banana", "Korogocho", "Ruai", "Machakos"]),
  makeArea("gov-muranga", "Murang'a Governor", ["Kambirwa", "Gatang'ara", "Weithaga", "Kayu", "Mairi", "Sabasaba", "Githunguri", "Karirau", "Kangema", "Gathinia", "Matharite", "Githumu", "Mukuyu"]),
  makeArea("gov-kariguini", "Kariguini Governor", ["Nyanduma", "Kariguini"]),
  makeArea("gov-laikipia", "Laikipia Governor", ["Gatero", "Boiman"]),
  makeArea("gov-kilifi", "Kilifi Governor", ["Kilifi", "Gede", "Msabaha", "Tezo", "Mariakani", "Kaembeni"]),
  makeArea("gov-mombasa", "Mombasa Governor", ["Kisimani", "Shariani", "Ganahola", "Ukunda", "Kilulu"]),
  makeArea("gov-eldoret", "Eldoret Governor", ["Eldoret", "Moi's Bridge", "Turkana", "Mbale Uganda", "Bungoma"]),
  makeArea("gov-naivasha", "Naivasha Governor", ["Kayole", "Rwanyambo", "Magina", "Munyu", "Mutonyora"]),
  makeArea("gov-limuru", "Limuru Governor", ["Tiekunu", "Ruhia", "Mwemutoni", "Mathore"]),
  makeArea("gov-nakuru", "Nakuru Governor", ["Kivumbini", "Gilgil", "Solai", "Sachangwan"]),
  makeArea("gov-meru", "Meru Governor", ["Gikumene", "Gikumeene", "Runogone", "Maua", "Nkubu", "Nkabune", "Nkandone", "Tiira", "Giaki"]),
  makeArea("gov-mukothima", "Mukothima Governor", ["Mukothima"]),
  makeArea("gov-taita-taveta", "Taita Taveta Governor", ["Taveta"]),
  makeArea("gov-kisumu", "Kisumu Governor", ["Nyamasaria"]),
  makeArea("gov-narok", "Narok Governor", ["Narok", "Nairekia Enkare", "Suswa", "Maaimahiu", "Olchorro", "Kisiriri", "Mau-Narok", "Isebania"]),
  makeArea("gov-nyeri", "Nyeri Governor", ["Nyeri", "Witemere (Nyeri)", "Ihururu", "Chaka", "Narumoru", "Karatina", "Kiangai", "Kiaruhui", "Bellevue"]),
  makeArea("gov-ukambani", "Ukambani Governor", ["Kitui", "Mbooni", "Nzeluni"]),
  makeArea("gov-kirinyaga", "Kirinyaga Governor", ["Embu", "Kimbimbi", "Kutus"]),
  makeArea("gov-kipipiri", "Kipipiri Governor", ["Engineer", "Kipipiri"]),
  makeArea("gov-londiani", "Londiani Governor", ["Londiani", "Molo", "Kericho"]),
  makeArea("gov-loitoktok", "Loitoktok Governor", ["Loitoktok", "Kimana"])
];

export const GOVERNOR_AREAS = Object.freeze(areas);

export function getGovernorArea(governorAreaId) {
  return GOVERNOR_AREAS.find((area) => area.governorAreaId === governorAreaId) || null;
}

export function getAllGovernors() {
  return GOVERNOR_AREAS.map((area) => freezeObject({
    governorAreaId: area.governorAreaId,
    name: area.name,
    congregations: area.congregations
  }));
}
