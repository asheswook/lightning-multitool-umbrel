const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const ini = require('ini');
const axios = require('axios');

const app = express();
const port = 3030;
const confPath = path.join(process.env.LMT_CONF_PATH || '/app', 'lmt.conf');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Helper function to read and parse the config file
function getConfig() {
    try {
        if (fs.existsSync(confPath)) {
            const configString = fs.readFileSync(confPath, 'utf-8');
            const config = ini.parse(configString);
            
            // Migration: Handle oksusu.enabled -> oksusu.enable
            if (config.Oksusu && config.Oksusu['oksusu.enabled'] !== undefined) {
                // Copy the old value to the new key
                config.Oksusu['oksusu.enable'] = config.Oksusu['oksusu.enabled'];
                // Remove the old key
                delete config.Oksusu['oksusu.enabled'];
                
                // Save the updated config back to file
                try {
                    fs.writeFileSync(confPath, ini.stringify(config, { section: '' }));
                    console.log('Migrated oksusu.enabled to oksusu.enable');
                } catch (writeError) {
                    console.error('Error writing migrated config:', writeError);
                }
            }
            
            return config;
        } else {
            // Return a default structure if the file doesn't exist
            return {
                General: {}, Oksusu: {}, Server: {}, LND: {}, LNURL: {}, Nostr: {}
            };
        }
    } catch (error) {
        console.error('Error reading config file:', error);
        return {
            General: {}, Oksusu: {}, Server: {}, LND: {}, LNURL: {}, Nostr: {}
        };
    }
}

app.get('/', (req, res) => {
    const config = getConfig();

    // Ensure boolean 'true' from ini is handled for checkboxes
    if (config.Oksusu && typeof config.Oksusu['oksusu.enable'] === 'boolean') {
        config.Oksusu['oksusu.enable'] = config.Oksusu['oksusu.enable'].toString();
    }
    if (config.Nostr && typeof config.Nostr['nostr.enable'] === 'boolean') {
        config.Nostr['nostr.enable'] = config.Nostr['nostr.enable'].toString();
    }

    res.render('index', { 
        config,
        saved: req.query.saved 
    });
});

app.post('/save', (req, res) => {
    const config = getConfig();

    // Update config with form data
    // General
    config.General['general.username'] = req.body['general.username'];

    // Oksusu
    config.Oksusu['oksusu.enable'] = req.body['oksusu.enable'] === 'on' ? 'true' : 'false';
    config.Oksusu['oksusu.token'] = req.body['oksusu.token'];
    config.Oksusu['oksusu.server'] = req.body['oksusu.server'];

    // Server
    config.Server['server.host'] = req.body['server.host'];
    config.Server['server.port'] = req.body['server.port'];

    // LND
    config.LND['lnd.host'] = req.body['lnd.host'];
    config.LND['lnd.macaroonpath'] = req.body['lnd.macaroonpath'];

    // LNURL
    config.LNURL['lnurl.domain'] = req.body['lnurl.domain'];
    config.LNURL['lnurl.min-sendable'] = req.body['lnurl.min-sendable'];
    config.LNURL['lnurl.max-sendable'] = req.body['lnurl.max-sendable'];
    config.LNURL['lnurl.comment-allowed'] = req.body['lnurl.comment-allowed'];

    // Nostr
    config.Nostr['nostr.enable'] = req.body['nostr.enable'] === 'on' ? 'true' : 'false';
    config.Nostr['nostr.privatekey'] = req.body['nostr.privatekey'];
    config.Nostr['nostr.publickey'] = req.body['nostr.publickey'];
    config.Nostr['nostr.relays'] = req.body['nostr.relays'];

    try {
        // Ensure the directory exists
        const dir = path.dirname(confPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(confPath, ini.stringify(config, { section: '' }));

        // Restart the core service
        const coreUrl = process.env.LMT_CORE_URL;
        console.log('Restarting Core service...', 'coreUrl', coreUrl);
        if (coreUrl) {
            axios.get(`${coreUrl}/api/stop`)
                .then(response => console.log('Core service restart requested.'))
                .catch(error => {
                    console.error('Error requesting Core service restart:', error);
                    // As per request, ignore any errors from the restart API call.
                });
        }

        res.redirect('/?saved=true');
    } catch (error) {
        console.error('Error writing config file:', error);
        res.status(500).send('Failed to save configuration.');
    }
});

app.listen(port, () => {
    console.log(`GUI server listening on port ${port}`);
});
