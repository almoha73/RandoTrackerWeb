// Attend que Leaflet et les modules Firebase soient prêts
document.addEventListener('DOMContentLoaded', () => {

    // 1. Initialisation de la carte (Centrée sur la France par défaut)
    const map = L.map('map').setView([46.603354, 1.888334], 6);

    // Ajout d'un fond de carte (OpenStreetMap, style dark/hiking)
    // On utilise ici OpenTopoMap pour avoir le relief, indispensable pour la rando !
    L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)'
    }).addTo(map);

    // Initialisation de la ligne (Polyline)
    // Le trait qui va montrer la progression (Rouge bien visible)
    const polyline = L.polyline([], {
        color: '#ff4757', // Couleur vive
        weight: 6,        // Épaisseur de la ligne
        opacity: 0.8,     // Légère transparence
        lineJoin: 'round' // Bords ronds pour un tracé propre
    }).addTo(map);

    // Marqueur pour la position actuelle
    let currentMarker = null;

    // Éléments du DOM pour le statut
    const statusText = document.getElementById('status-text');
    const indicator = document.getElementById('connection-status');

    // 2. Connexion à Firebase DB
    // On vérifie que window.firebaseDB est bien là (chargé depuis index.html)
    setTimeout(() => {
        if (!window.firebaseDB) {
            console.error("Firebase n'est pas configuré. Veuillez ajouter vos clés dans index.html.");
            statusText.textContent = "Erreur: Firebase non configuré";
            return;
        }

        const db = window.firebaseDB;

        // On écoute le nœud 'locations' de la base de données
        const locationsRef = db.ref('locations');

        statusText.textContent = "Connecté (en attente de GPS...)";
        indicator.classList.remove('offline');
        indicator.classList.add('online');

        // Chaque fois qu'une nouvelle donnée est ajoutée ou modifiée dans "locations"
        locationsRef.on('value', (snapshot) => {
            const data = snapshot.val();
            
            if (data) {
                // Transformer l'objet (ou tableau) Firebase en tableau de coordonnées
                // On garde aussi les données complètes pour l'export GPX
                let points = [];
                window.gpxDataPoints = []; // Tableau complet pour le GPX

                for (let key in data) {
                    if (data[key].lat && data[key].lng) {
                        points.push([data[key].lat, data[key].lng]);
                        window.gpxDataPoints.push({
                            lat: data[key].lat,
                            lon: data[key].lng, // GPX requiert 'lon'
                            time: data[key].timestamp ? new Date(data[key].timestamp).toISOString() : new Date().toISOString()
                        });
                    }
                }

                if (points.length > 0) {
                    // Afficher le bouton GPX
                    document.getElementById('export-gpx').style.display = 'block';

                    // Mettre à jour la ligne avec tous les points
                    polyline.setLatLngs(points);

                    // Récupérer le dernier point connu (position actuelle)
                    const lastPoint = points[points.length - 1];

                    // Créer ou déplacer le marqueur de position actuelle
                    if (!currentMarker) {
                        currentMarker = L.circleMarker(lastPoint, {
                            radius: 8,
                            fillColor: "#1e90ff",
                            color: "#fff",
                            weight: 2,
                            opacity: 1,
                            fillOpacity: 0.9
                        }).addTo(map);
                        
                        // Centrer la carte sur le premier signal reçu (zoom proche)
                        map.setView(lastPoint, 15);
                    } else {
                        currentMarker.setLatLng(lastPoint);
                        // map.panTo(lastPoint); // Optionnel : faire suivre la carte avec la position réelle
                    }

                    statusText.textContent = "Réception du GPS active";
                }
            } else {
                console.log("Aucune trace dans la base de données.");
                // Réinitialiser la carte si la base est vidée
                polyline.setLatLngs([]);
                window.gpxDataPoints = [];
                if (currentMarker) {
                    map.removeLayer(currentMarker);
                    currentMarker = null;
                }
                document.getElementById('export-gpx').style.display = 'none';
                statusText.textContent = "Connecté (en attente de GPS...)";
            }
        }, (error) => {
            console.error("Erreur de connexion Firebase: ", error);
            statusText.textContent = "Erreur de connexion DB";
            indicator.classList.remove('online');
            indicator.classList.add('offline');
        });

    }, 1000); // Petit délai pour laisser Firebase s'initialiser

    // 3. Bouton Exporter GPX
    document.getElementById('export-gpx').addEventListener('click', () => {
        if (!window.gpxDataPoints || window.gpxDataPoints.length === 0) {
            alert("Aucune donnée à exporter.");
            return;
        }

        let gpxData = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RandoTrackerWeb" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Trace RandoTracker</name>
    <trkseg>`;

        window.gpxDataPoints.forEach(pt => {
            gpxData += `\n      <trkpt lat="${pt.lat}" lon="${pt.lon}">
        <time>${pt.time}</time>
      </trkpt>`;
        });

        gpxData += `
    </trkseg>
  </trk>
</gpx>`;

        // Création du fichier téléchargeable
        const blob = new Blob([gpxData], { type: 'application/gpx+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Trace_Rando_${new Date().toISOString().slice(0, 10)}.gpx`; // Nom du fichier : Trace_Rando_YYYY-MM-DD.gpx
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    // 4. Bouton Effacer la trace
    document.getElementById('clear-trace').addEventListener('click', () => {
        if (confirm("Êtes-vous sûr de vouloir effacer toute la trace enregistrée ? (Action irréversible)")) {
            if (window.firebaseDB) {
                const locationsRef = window.firebaseDB.ref('locations');
                locationsRef.remove()
                    .then(() => {
                        console.log("Trace effacée avec succès !");
                    })
                    .catch((error) => {
                        console.error("Erreur lors de l'effacement :", error);
                        alert("Une erreur est survenue lors de l'effacement.");
                    });
            }
        }
    });

});
