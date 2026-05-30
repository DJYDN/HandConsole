use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConnectionStatus {
    Idle,
    Scanning,
    Connecting,
    Connected,
    Reconnecting,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConnectionType {
    Serial,
    Ble,
    Simulator,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionState {
    pub status: ConnectionStatus,
    pub connection_type: ConnectionType,
    pub id: String,
    pub port_name: String,
    pub error_message: Option<String>,
    pub reconnect_attempts: u32,
    pub max_reconnect_attempts: u32,
    pub reconnect_delay_ms: u64,
}

impl ConnectionState {
    pub fn new(connection_type: ConnectionType, max_reconnect: u32) -> Self {
        Self {
            status: ConnectionStatus::Idle,
            connection_type,
            id: String::new(),
            port_name: String::new(),
            error_message: None,
            reconnect_attempts: 0,
            max_reconnect_attempts: max_reconnect,
            reconnect_delay_ms: 2000,
        }
    }

    pub fn transition(&mut self, status: ConnectionStatus) {
        tracing::info!(
            "Connection {:?}: {:?} → {:?}",
            self.id,
            self.status,
            status
        );
        self.status = status;
    }

    pub fn set_connected(&mut self, id: &str, port: &str) {
        self.id = id.into();
        self.port_name = port.into();
        self.error_message = None;
        self.reconnect_attempts = 0;
        self.transition(ConnectionStatus::Connected);
    }

    pub fn set_disconnected(&mut self) {
        self.transition(ConnectionStatus::Idle);
    }

    pub fn set_error(&mut self, msg: &str) {
        self.error_message = Some(msg.into());
        self.transition(ConnectionStatus::Error);
    }

    pub fn start_reconnect(&mut self) {
        if self.reconnect_attempts < self.max_reconnect_attempts {
            self.reconnect_attempts += 1;
            self.transition(ConnectionStatus::Reconnecting);
            tracing::warn!(
                "Reconnect attempt {}/{}",
                self.reconnect_attempts,
                self.max_reconnect_attempts
            );
        } else {
            self.set_error(&format!(
                "Max reconnect attempts ({}) reached",
                self.max_reconnect_attempts
            ));
        }
    }
}
