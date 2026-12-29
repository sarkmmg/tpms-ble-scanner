package com.example.tpmsscanner.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.tpmsscanner.TirePosition
import com.example.tpmsscanner.TireSensorData

@Composable
fun TpmsScreen(
    tires: Map<TirePosition, TireSensorData>,
    selectedTire: TirePosition?,
    isScanning: Boolean,
    rssiThreshold: Int,
    statusText: String,
    onSelectTire: (TirePosition) -> Unit,
    onToggleScan: () -> Unit,
    onRssiThresholdChange: (Int) -> Unit,
    onClearAll: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0D1117))
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "TPMS BLE სკანერი",
            color = Color(0xFFE6EDF3),
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = statusText,
            color = if (isScanning) Color(0xFF3FB950) else Color(0xFF8B949E),
            fontSize = 13.sp
        )
        Spacer(modifier = Modifier.height(20.dp))

        // მანქანის სქემა და 4 საბურავი
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(340.dp),
            contentAlignment = Alignment.Center
        ) {
            Canvas(modifier = Modifier.size(width = 160.dp, height = 300.dp)) {
                drawRoundRect(
                    color = Color(0xFF161B22),
                    topLeft = Offset.Zero,
                    size = size,
                    cornerRadius = CornerRadius(48f, 48f)
                )
                drawRoundRect(
                    color = Color(0xFF30363D),
                    topLeft = Offset.Zero,
                    size = size,
                    cornerRadius = CornerRadius(48f, 48f),
                    style = Stroke(width = 4f)
                )
                drawRoundRect(
                    color = Color(0xFF21262D),
                    topLeft = Offset(24f, 70f),
                    size = Size(size.width - 48f, 65f),
                    cornerRadius = CornerRadius(18f, 18f)
                )
                drawRoundRect(
                    color = Color(0xFF21262D),
                    topLeft = Offset(28f, size.height - 95f),
                    size = Size(size.width - 56f, 45f),
                    cornerRadius = CornerRadius(14f, 14f)
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(280.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    TireCard(
                        TirePosition.FL,
                        tires[TirePosition.FL],
                        selectedTire == TirePosition.FL,
                        isScanning
                    ) {
                        onSelectTire(TirePosition.FL)
                    }
                    TireCard(
                        TirePosition.FR,
                        tires[TirePosition.FR],
                        selectedTire == TirePosition.FR,
                        isScanning
                    ) {
                        onSelectTire(TirePosition.FR)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    TireCard(
                        TirePosition.RL,
                        tires[TirePosition.RL],
                        selectedTire == TirePosition.RL,
                        isScanning
                    ) {
                        onSelectTire(TirePosition.RL)
                    }
                    TireCard(
                        TirePosition.RR,
                        tires[TirePosition.RR],
                        selectedTire == TirePosition.RR,
                        isScanning
                    ) {
                        onSelectTire(TirePosition.RR)
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // RSSI დისტანციის ფილტრი
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFF161B22))
                .padding(12.dp)
        ) {
            Text(
                text = "მიახლოების ზღვარი (RSSI): $rssiThreshold dBm",
                color = Color(0xFFC9D1D9),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium
            )
            Slider(
                value = rssiThreshold.toFloat(),
                onValueChange = { onRssiThresholdChange(it.toInt()) },
                valueRange = -80f..-35f,
                colors = SliderDefaults.colors(
                    thumbColor = Color(0xFF3FB950),
                    activeTrackColor = Color(0xFF238636)
                )
            )
            Text(
                text = "-45 dBm = ძალიან ახლოს (~5-15 სმ) | -70 dBm = შორიდან",
                color = Color(0xFF8B949E),
                fontSize = 11.sp
            )
        }

        Spacer(modifier = Modifier.height(14.dp))

        // ღილაკები
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Button(
                onClick = onToggleScan,
                enabled = selectedTire != null,
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isScanning) Color(0xFFDA3633) else Color(0xFF238636)
                )
            ) {
                Text(if (isScanning) "გაჩერება" else "სკანირება (მიადე)", color = Color.White)
            }
            OutlinedButton(
                onClick = onClearAll,
                modifier = Modifier.height(48.dp)
            ) {
                Text("გასუფთავება", color = Color(0xFFE6EDF3))
            }
        }

        // არჩეული საბურავის დეტალები
        selectedTire?.let { pos ->
            val data = tires[pos]
            Spacer(modifier = Modifier.height(14.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xFF161B22))
                    .border(1.dp, Color(0xFF30363D), RoundedCornerShape(12.dp))
                    .padding(12.dp)
            ) {
                Text(pos.label, color = Color(0xFF58A6FF), fontWeight = FontWeight.Bold)
                if (data != null) {
                    Text(
                        "MAC: ${data.macAddress}",
                        color = Color(0xFFE6EDF3),
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.sp
                    )
                    Text(
                        "RSSI: ${data.rssi} dBm",
                        color = Color(0xFF3FB950),
                        fontSize = 12.sp
                    )
                    Text(
                        "HEX: ${data.rawHex}",
                        color = Color(0xFF8B949E),
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp
                    )
                } else {
                    Text(
                        "ჯერ არ არის შენახული. დააჭირე სკანირებას და მიუახლოვე საბურავს.",
                        color = Color(0xFF8B949E),
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}

@Composable
private fun TireCard(
    position: TirePosition,
    data: TireSensorData?,
    isSelected: Boolean,
    isScanning: Boolean,
    onClick: () -> Unit
) {
    val borderColor = when {
        isSelected && isScanning -> Color(0xFF3FB950)
        isSelected -> Color(0xFF58A6FF)
        data != null -> Color(0xFF238636)
        else -> Color(0xFF30363D)
    }
    Column(
        modifier = Modifier
            .width(104.dp)
            .height(92.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0xFF161B22))
            .border(2.dp, borderColor, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(8.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            position.name,
            color = Color(0xFFE6EDF3),
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp
        )
        Spacer(modifier = Modifier.height(4.dp))
        if (data != null) {
            Text(
                data.macAddress.takeLast(8),
                color = Color(0xFF3FB950),
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                "${data.rssi} dBm",
                color = Color(0xFF8B949E),
                fontSize = 10.sp
            )
        } else {
            Text("ცარიელი", color = Color(0xFF8B949E), fontSize = 11.sp)
        }
    }
}
