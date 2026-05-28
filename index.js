const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
const { Client } = require('@iota/sdk');

/* =========================================
   EXPRESS
========================================= */

const app = express();

app.use(cors());
app.use(express.json());

/* =========================================
   MONGODB
========================================= */

const mongoUri =
'mongodb+srv://imagesstech_db_user:kiPNgUens1h1FPts@cluster0.5y4fufi.mongodb.net/?appName=Cluster0';

const mongoClient =
new MongoClient(mongoUri);

let db;

/* =========================================
   IOTA / SHIMMER TESTNET
========================================= */

const clientIOTA =
new Client({

    nodes: [
      'https://api.shimmer.network'
    ]
});

/* =========================================
   VARIABLES GLOBALES
========================================= */

let minuteReadings = [];

let lastHourlySave =
Date.now();

/* =========================================
   CONECTAR MONGODB
========================================= */

async function connectMongo() {

    try {

        await mongoClient.connect();

        db =
          mongoClient.db('iot_gas');

        console.log(
          'MongoDB conectado'
        );

    } catch (error) {

        console.log(
          'Error MongoDB:',
          error.message
        );
    }
}

/* =========================================
   ENVIAR A IOTA
========================================= */

async function sendToIOTA(summary) {

    try {

        console.log(
          'Enviando a IOTA...'
        );

        const block =
          await clientIOTA.buildAndPostBlock(

            null,

            {

                taggedDataPayload: {

                    type: 5,

                    tag:
                      '0x' +
                      Buffer
                        .from('MQ5-HOURLY')
                        .toString('hex'),

                    data:
                      '0x' +
                      Buffer
                        .from(
                          JSON.stringify(summary)
                        )
                        .toString('hex')
                }
            }
        );

        console.log(
          'MEDIA ENVIADA A IOTA'
        );

        console.log(
          'BLOCK ID:',
          block
        );

    } catch (error) {

        console.log(
          'ERROR COMPLETO:'
        );

        console.dir(
          error,
          { depth: null }
        );
    }
}

/* =========================================
   ALERTAS
========================================= */

function detectAlert(avgGas) {

    if (avgGas > 1800) {

        console.log(
          '⚠ ALERTA GAS ALTO'
        );

        return true;
    }

    return false;
}

/* =========================================
   GUARDAR LECTURA MINUTO
========================================= */

async function saveMinuteReading(data) {

    try {

        await db
          .collection(
            'minute_readings'
          )
          .insertOne(data);

        console.log(
          'Lectura minuto guardada'
        );

    } catch (error) {

        console.log(
          'Error Mongo:',
          error.message
        );
    }
}

/* =========================================
   GENERAR RESUMEN HORARIO
========================================= */

async function generateHourlySummary() {

    if (
      minuteReadings.length === 0
    ) {

        return;
    }

    console.log(
      'Calculando media horaria'
    );

    const total =
      minuteReadings.reduce(

        (sum, item) =>

          sum + item.gasValue,

        0
      );

    const avgGas =
      total / minuteReadings.length;

    const maxGas =
      Math.max(

        ...minuteReadings.map(

          x => x.gasValue
        )
      );

    const minGas =
      Math.min(

        ...minuteReadings.map(

          x => x.gasValue
        )
      );

    const summary = {

        type:
          'HOURLY_SUMMARY',

        timestamp:
          new Date(),

        avgGas,

        maxGas,

        minGas,

        samples:
          minuteReadings.length,

        alert:
          detectAlert(avgGas)
    };

    console.log(
      'RESUMEN:',
      summary
    );

    /* =========================
       GUARDAR RESUMEN MONGO
    ========================= */

    try {

        await db
          .collection(
            'hourly_summaries'
          )
          .insertOne(summary);

        console.log(
          'Resumen horario guardado'
        );

    } catch (error) {

        console.log(
          'Error Mongo:',
          error.message
        );
    }

    /* =========================
       ENVIAR A IOTA
    ========================= */

    await sendToIOTA(summary);

    /* =========================
       LIMPIAR ARRAY
    ========================= */

    minuteReadings = [];
}

/* =========================================
   API GAS
========================================= */

app.post(
'/gas',

async (req, res) => {

    try {

        const data = {

            device:
              req.body.device,

            gasValue:
              req.body.gasValue,

            status:
              req.body.status,

            timestamp:
              new Date()
        };

        console.log(
          'Dato recibido:',
          data
        );

        /* =====================
           GUARDAR MONGO
        ===================== */

        await saveMinuteReading(data);

        /* =====================
           ARRAY EN MEMORIA
        ===================== */

        minuteReadings.push(data);

        /* =====================
           GENERAR CADA HORA
        ===================== */

        const now =
          Date.now();

        const oneHour =
          60 * 60 * 1000;

        if (

          now -
          lastHourlySave
          >= oneHour
        ) {

            await generateHourlySummary();

            lastHourlySave =
              now;
        }

        res.json({

            success: true
        });

    } catch (error) {

        console.log(
          error.message
        );

        res.status(500).json({

            success: false
        });
    }
});

/* =========================================
   START SERVER
========================================= */

async function startServer() {

    await connectMongo();

    app.listen(3000, () => {

        console.log(
          'Servidor IoT activo'
        );
    });
}

startServer();