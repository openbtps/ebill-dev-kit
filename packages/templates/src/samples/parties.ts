// Who the samples are from and for: an ordinary pair with every detail, the longest names and addresses eBill takes,
// and names in Latin Extended letters. Fictional; every email is at example.com and every Ebill address at
// ebilladdress.example, so nothing here reaches anyone.

export interface Party {
  name: string;
  email: string;
  phone: string;
  address: string;
  identifiers: Record<string, string>;
  ebillAddress: string;
}

export const SENDER: Party = {
  name: "Harbour & Vine Studio Pty Ltd",
  email: "accounts@harbourvine.example.com",
  phone: "+61 2 9000 0000",
  address: "Level 3, 18 Pier Street, Pyrmont NSW 2009, Australia",
  identifiers: { "au:abn": "51824753556", "au:acn": "824753556" },
  ebillAddress: "harbourvine$ebilladdress.example",
};

export const RECIPIENT: Party = {
  name: "Kauri Constructions Pty Ltd",
  email: "ap@kauri.example.com",
  phone: "+61 2 9000 0001",
  address: "22 Wharf Road, Harbourside NSW 2000, Australia",
  identifiers: { "au:abn": "33102417032" },
  ebillAddress: "kauri$ebilladdress.example",
};

/** `words` repeated, cut to exactly `length` characters at a space. */
function longText(words: string, length: number): string {
  let text = words;
  while (text.length < length) text += ` ${words}`;
  const cut = text.slice(0, length);
  return cut.endsWith(" ") ? `${cut.slice(0, -1)}s` : cut;
}

/** The longest names and addresses: 200 characters, as eBill and BTPS take them. */
export const LONG_SENDER: Party = {
  ...SENDER,
  name: longText("The Southern Highlands Regional Cooperative of Heritage Stonemasons, Joiners and Restoration Carpenters", 200),
  address: longText("Unit 1204, Tower B, The Promenade Commercial Centre, 1180-1196 Great Western Highway, Lower Mountains Business Park", 300),
  email: "accounts.receivable.department@southern-highlands-heritage-cooperative.example.com",
  identifiers: { "au:abn": "51824753556", "au:acn": "824753556", "au:gst": "51824753556", "nz:gst": "123456789", "gb:vat": "GB123456789" },
  ebillAddress: "southern-highlands-heritage-cooperative$ebilladdress.example",
};

export const LONG_RECIPIENT: Party = {
  ...RECIPIENT,
  name: longText("Department of Infrastructure, Transport, Regional Development, Communications and the Arts, Procurement Branch", 200),
  address: longText("Accounts Payable Shared Services Centre, GPO Box 594, Canberra Business District, Australian Capital Territory", 300),
  email: "accounts-payable-shared-services@infrastructure-procurement.example.com",
  ebillAddress: "infrastructure-procurement-shared-services$ebilladdress.example",
};

/** Names and places in Latin Extended letters (ą, ł, ő, ş): every face must draw them. */
export const LATIN_SENDER: Party = {
  ...SENDER,
  name: "Zażółć Gęślą Jaźń Spółka z o.o.",
  address: "ul. Świętokrzyska 12, 00-916 Warszawa, Polska",
  email: "ksiegowosc@gesla.example.com",
  identifiers: { "pl:nip": "5260250995" },
  ebillAddress: "gesla$ebilladdress.example",
};

export const LATIN_RECIPIENT: Party = {
  ...RECIPIENT,
  name: "Őrség Erdő Kft. & Şişli Ticaret A.Ş.",
  address: "Győri út 14, 9025 Győr, Magyarország",
  email: "szamla@orseg.example.com",
  ebillAddress: "orseg$ebilladdress.example",
};

/** A party as a BTPS issuer. */
export const issuerOf = (party: Party) => ({
  name: party.name,
  email: party.email,
  phone: party.phone,
  address: party.address,
  identifiers: party.identifiers,
});
