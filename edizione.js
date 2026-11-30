/* Quale copia di Che Alimentazione Devastante è questa. Vale per la pagina e per il service worker (self = window o worker).
   Stesso schema di Che Conti Devastanti: un'edizione per un amico avrebbe chiave, memorie e nome suoi. */
self.EDIZIONE = {
  nome: 'principale',
  titolo: 'Che Alimentazione Devastante',
  chiave: 'alimentazione.v1',            // dove stanno i dati: non cambiarla, o l'app non li ritrova
  chiavePref: 'alimentazione.preferenze',
  cache: 'alim-'                          // prefisso delle memorie del service worker (diverso da «conti-»: stesso dominio)
};
