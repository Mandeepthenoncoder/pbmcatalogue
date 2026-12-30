-- Words the catalogers see on day one. The admin can add, rename or hide any of them.
insert into public.options (kind, label_en, label_hi, label_te, icon, sort) values
  ('piece', 'Tops',       'टॉप्स',      'టాప్స్',        'tops',     10),
  ('piece', '1 row mala', '1 लड़ी माला', '1 వరుస మాల',   'mala1',    20),
  ('piece', '2 row mala', '2 लड़ी माला', '2 వరుసల మాల',  'mala2',    30),
  ('piece', '3 row mala', '3 लड़ी माला', '3 వరుసల మాల',  'mala3',    40),
  ('piece', 'Ring',       'अंगूठी',      'ఉంగరం',        'ring',     50),
  ('piece', 'Bracelet',   'ब्रेसलेट',     'బ్రాస్‌లెట్',     'bracelet', 60),
  ('piece', 'Bangle',     'चूड़ी',        'గాజు',         'bangle',   70),
  ('piece', 'Locket set', 'लॉकेट सेट',   'లాకెట్ సెట్',    'locket',   80),
  ('piece', 'Chain',      'चेन',        'చైన్',          'chain',    90),
  ('piece', 'Mangalsutra','मंगलसूत्र',    'మంగళసూత్రం',    'mangalsutra', 100),
  ('piece', 'Cufflinks',  'कफ़लिंक',     'కఫ్‌లింక్స్',     'cufflinks', 110);

insert into public.options (kind, label_en, label_hi, label_te, icon, prefix, sort) values
  ('shelf', 'Plain',     'सादा',    'సాదా',       'plain',     'P', 10),
  ('shelf', 'Butterfly', 'तितली',   'సీతాకోకచిలుక', 'butterfly', 'B', 20),
  ('shelf', 'Flower',    'फूल',     'పువ్వు',       'flower',    'F', 30),
  ('shelf', 'Leaf',      'पत्ती',    'ఆకు',        'leaf',      'L', 40),
  ('shelf', 'Peacock',   'मोर',     'నెమలి',       'peacock',   'K', 50),
  ('shelf', 'Drop',      'बूँद',     'చుక్క',        'drop',      'D', 60),
  ('shelf', 'Other',     'अन्य',    'ఇతర',        'other',     'X', 90);

insert into public.options (kind, label_en, label_hi, label_te, hex, sort) values
  ('colour', 'White',    'सफ़ेद',    'తెలుపు',    '#f7f5ef', 10),
  ('colour', 'Peach',    'पीच',     'పీచ్',      '#f3c3a5', 20),
  ('colour', 'Lavender', 'लैवेंडर',   'లావెండర్',   '#c9b8e4', 30),
  ('colour', 'Grey',     'स्लेटी',    'బూడిద',    '#9a9da6', 40),
  ('colour', 'Pink',     'गुलाबी',   'గులాబీ',    '#eeb4c4', 50),
  ('colour', 'Golden',   'सुनहरा',   'బంగారు',    '#dfb862', 60),
  ('colour', 'Black',    'काला',    'నలుపు',     '#34343c', 70);

insert into public.options (kind, label_en, label_hi, label_te, sort) values
  ('shape', 'Round',  'गोल',   'గుండ్రం', 10),
  ('shape', 'Button', 'बटन',   'బటన్',   20),
  ('shape', 'Kanki',  'कनकी',  'కంకి',    30),
  ('pearl', 'South Sea', 'साउथ सी', 'సౌత్ సీ', 10),
  ('pearl', 'JCP',       'JCP',    'JCP',    20),
  ('pearl', 'BTP',       'BTP',    'BTP',    30),
  ('pearl', 'Keshi',     'केशी',    'కేశి',    40);

insert into public.vendors (code, name) values ('HM', 'Hyderabad Moti House');
