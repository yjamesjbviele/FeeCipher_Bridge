import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface BridgeData {
  id: string;
  name: string;
  encryptedFee: string;
  publicTime: number;
  publicSecurity: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [bridges, setBridges] = useState<BridgeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingBridge, setCreatingBridge] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newBridgeData, setNewBridgeData] = useState({ name: "", fee: "", time: "", security: "", description: "" });
  const [selectedBridge, setSelectedBridge] = useState<BridgeData | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, avgFee: 0, avgTime: 0 });
  const [realTimeData, setRealTimeData] = useState({ activePaths: 0, lowestFee: 0, fastestTime: 0 });
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setBridges([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const bridgesList: BridgeData[] = [];
      let totalFee = 0;
      let totalTime = 0;
      let verifiedCount = 0;
      let lowestFee = Infinity;
      let fastestTime = Infinity;
      let activePaths = 0;

      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const bridge: BridgeData = {
            id: businessId,
            name: businessData.name,
            encryptedFee: businessId,
            publicTime: Number(businessData.publicValue1) || 0,
            publicSecurity: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          };
          
          bridgesList.push(bridge);
          
          if (businessData.isVerified) {
            verifiedCount++;
            totalFee += Number(businessData.decryptedValue) || 0;
            lowestFee = Math.min(lowestFee, Number(businessData.decryptedValue) || Infinity);
          }
          
          totalTime += Number(businessData.publicValue1) || 0;
          fastestTime = Math.min(fastestTime, Number(businessData.publicValue1) || Infinity);
          activePaths++;
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setBridges(bridgesList);
      setStats({
        total: bridgesList.length,
        verified: verifiedCount,
        avgFee: verifiedCount > 0 ? totalFee / verifiedCount : 0,
        avgTime: bridgesList.length > 0 ? totalTime / bridgesList.length : 0
      });
      setRealTimeData({
        activePaths,
        lowestFee: lowestFee === Infinity ? 0 : lowestFee,
        fastestTime: fastestTime === Infinity ? 0 : fastestTime
      });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setBridges([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createBridge = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingBridge(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating bridge with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const feeValue = parseInt(newBridgeData.fee) || 0;
      const businessId = `bridge-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, feeValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newBridgeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newBridgeData.time) || 0,
        parseInt(newBridgeData.security) || 0,
        newBridgeData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setUserHistory(prev => [`Created bridge: ${newBridgeData.name}`, ...prev.slice(0, 9)]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Bridge created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewBridgeData({ name: "", fee: "", time: "", security: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingBridge(false); 
    }
  };

  const handleDecryptClick = async (bridgeId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(bridgeId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        setUserHistory(prev => [`Decrypted bridge: ${storedValue}`, ...prev.slice(0, 9)]);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setUserHistory(prev => [`Decrypted bridge: ${clearValue}`, ...prev.slice(0, 9)]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract call failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredBridges = bridges.filter(bridge => {
    const matchesSearch = bridge.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         bridge.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = !filterVerified || bridge.isVerified;
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted bridge system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔐</div>
          <h1>FeeCipher Bridge</h1>
        </div>
        
        <div className="header-actions">
          <div className="search-box">
            <input
              type="text"
              placeholder="Search bridges..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button 
            onClick={handleIsAvailable} 
            className="available-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Bridge
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="central-container">
        <div className="central-content">
          <div className="main-panel metal-panel">
            <div className="panel-header">
              <h2>Cross-chain Fee Dashboard</h2>
              <div className="filter-controls">
                <label className="filter-toggle">
                  <input
                    type="checkbox"
                    checked={filterVerified}
                    onChange={(e) => setFilterVerified(e.target.checked)}
                  />
                  <span>Verified Only</span>
                </label>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "⏳" : "🔄"}
                </button>
              </div>
            </div>
            
            <div className="stats-grid">
              <div className="stat-card metal-card">
                <div className="stat-icon">🌉</div>
                <div className="stat-content">
                  <div className="stat-label">Total Bridges</div>
                  <div className="stat-value">{stats.total}</div>
                </div>
              </div>
              
              <div className="stat-card metal-card">
                <div className="stat-icon">✅</div>
                <div className="stat-content">
                  <div className="stat-label">Verified</div>
                  <div className="stat-value">{stats.verified}</div>
                </div>
              </div>
              
              <div className="stat-card metal-card">
                <div className="stat-icon">💰</div>
                <div className="stat-content">
                  <div className="stat-label">Avg Fee</div>
                  <div className="stat-value">{stats.avgFee.toFixed(2)}</div>
                </div>
              </div>
              
              <div className="stat-card metal-card">
                <div className="stat-icon">⚡</div>
                <div className="stat-content">
                  <div className="stat-label">Avg Time</div>
                  <div className="stat-value">{stats.avgTime.toFixed(1)}s</div>
                </div>
              </div>
            </div>
            
            <div className="realtime-panel metal-card">
              <h3>Real-time Metrics</h3>
              <div className="realtime-metrics">
                <div className="metric">
                  <span className="metric-label">Active Paths</span>
                  <span className="metric-value glowing">{realTimeData.activePaths}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Lowest Fee</span>
                  <span className="metric-value glowing">{realTimeData.lowestFee}</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Fastest Time</span>
                  <span className="metric-value glowing">{realTimeData.fastestTime}s</span>
                </div>
              </div>
            </div>
          </div>
          
          <div className="bridges-list">
            {filteredBridges.length === 0 ? (
              <div className="no-bridges">
                <p>No bridges found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Bridge"}
                </button>
              </div>
            ) : filteredBridges.map((bridge, index) => (
              <div 
                className={`bridge-item metal-card ${selectedBridge?.id === bridge.id ? "selected" : ""} ${bridge.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedBridge(bridge)}
              >
                <div className="bridge-header">
                  <div className="bridge-title">{bridge.name}</div>
                  <div className="bridge-status">
                    {bridge.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                  </div>
                </div>
                <div className="bridge-description">{bridge.description}</div>
                <div className="bridge-meta">
                  <span>⏱️ {bridge.publicTime}s</span>
                  <span>🛡️ {bridge.publicSecurity}/10</span>
                  <span>👤 {bridge.creator.substring(0, 6)}...{bridge.creator.substring(38)}</span>
                </div>
                {bridge.isVerified && bridge.decryptedValue && (
                  <div className="bridge-fee">Fee: {bridge.decryptedValue}</div>
                )}
              </div>
            ))}
          </div>
        </div>
        
        <div className="side-panels">
          <div className="history-panel metal-panel">
            <h3>Operation History</h3>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <p className="no-history">No operations yet</p>
              ) : (
                userHistory.map((item, index) => (
                  <div className="history-item" key={index}>
                    <span className="history-icon">•</span>
                    <span className="history-text">{item}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          
          <div className="fhe-info-panel metal-panel">
            <h3>FHE Process</h3>
            <div className="fhe-steps">
              <div className="step">
                <div className="step-number">1</div>
                <div className="step-content">
                  <h4>Encrypt Fee</h4>
                  <p>Fee encrypted with FHE</p>
                </div>
              </div>
              <div className="step">
                <div className="step-number">2</div>
                <div className="step-content">
                  <h4>Store On-chain</h4>
                  <p>Encrypted data stored</p>
                </div>
              </div>
              <div className="step">
                <div className="step-number">3</div>
                <div className="step-content">
                  <h4>Decrypt Locally</h4>
                  <p>Client-side decryption</p>
                </div>
              </div>
              <div className="step">
                <div className="step-number">4</div>
                <div className="step-content">
                  <h4>Verify On-chain</h4>
                  <p>Proof verification</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateBridge 
          onSubmit={createBridge} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingBridge} 
          bridgeData={newBridgeData} 
          setBridgeData={setNewBridgeData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedBridge && (
        <BridgeDetailModal 
          bridge={selectedBridge} 
          onClose={() => { 
            setSelectedBridge(null);
          }} 
          isDecrypting={fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedBridge.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateBridge: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  bridgeData: any;
  setBridgeData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, bridgeData, setBridgeData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'fee' || name === 'time' || name === 'security') {
      const intValue = value.replace(/[^\d]/g, '');
      setBridgeData({ ...bridgeData, [name]: intValue });
    } else {
      setBridgeData({ ...bridgeData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-bridge-modal">
        <div className="modal-header">
          <h2>New Cross-chain Bridge</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Fee encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Bridge Name *</label>
            <input 
              type="text" 
              name="name" 
              value={bridgeData.name} 
              onChange={handleChange} 
              placeholder="Enter bridge name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Fee (Integer only) *</label>
            <input 
              type="number" 
              name="fee" 
              value={bridgeData.fee} 
              onChange={handleChange} 
              placeholder="Enter fee..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Time (seconds) *</label>
            <input 
              type="number" 
              min="1" 
              name="time" 
              value={bridgeData.time} 
              onChange={handleChange} 
              placeholder="Enter time..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Security Score (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="security" 
              value={bridgeData.security} 
              onChange={handleChange} 
              placeholder="Enter security score..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={bridgeData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !bridgeData.name || !bridgeData.fee || !bridgeData.time || !bridgeData.security || !bridgeData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Bridge"}
          </button>
        </div>
      </div>
    </div>
  );
};

const BridgeDetailModal: React.FC<{
  bridge: BridgeData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ bridge, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const [localDecrypted, setLocalDecrypted] = useState<number | null>(null);

  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setLocalDecrypted(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="bridge-detail-modal">
        <div className="modal-header">
          <h2>Bridge Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="bridge-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{bridge.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{bridge.creator.substring(0, 6)}...{bridge.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(bridge.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Time:</span>
              <strong>{bridge.publicTime}s</strong>
            </div>
            <div className="info-item">
              <span>Security:</span>
              <strong>{bridge.publicSecurity}/10</strong>
            </div>
          </div>
          
          <div className="description-section">
            <h3>Description</h3>
            <p>{bridge.description}</p>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Fee Data</h3>
            
            <div className="data-row">
              <div className="data-label">Fee Value:</div>
              <div className="data-value">
                {bridge.isVerified && bridge.decryptedValue ? 
                  `${bridge.decryptedValue} (Verified)` : 
                  localDecrypted !== null ? 
                  `${localDecrypted} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect Wallet
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(bridge.isVerified || localDecrypted !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Decrypting..."
                  ) : bridge.isVerified ? (
                    "✅ Verified"
                  ) : localDecrypted !== null ? (
                    "🔄 Re-decrypt"
                  ) : (
                    "🔓 Decrypt Fee"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-process">
              <div className="process-step">
                <div className="step-icon">🔐</div>
                <div className="step-desc">Fee encrypted with FHE</div>
              </div>
              <div className="process-arrow">→</div>
              <div className="process-step">
                <div className="step-icon">⚡</div>
                <div className="step-desc">Stored on-chain</div>
              </div>
              <div className="process-arrow">→</div>
              <div className="process-step">
                <div className="step-icon">🔓</div>
                <div className="step-desc">Local decryption</div>
              </div>
              <div className="process-arrow">→</div>
              <div className="process-step">
                <div className="step-icon">✅</div>
                <div className="step-desc">On-chain verification</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!bridge.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Decrypting..." : "Decrypt Fee"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;